-- =========================================================================
-- MIGRATION: 20261130_0084_AdmissionListScopeAndPartyPagedScope.sql
-- Module: AdmissionVisa + Party360 + Student Directory
-- Mô tả (bổ sung cho 0083 — đồng bộ phạm vi list với detail):
--   1. sp_Admission_Application_GetPagedList (0015): gom ScopeLegalEntityId của MỌI membership có
--      admission.application.view rồi lọc a.LegalEntityId IN (...), không xét ScopeType, không xét
--      Identity_Users.IsActive, admin không xét user active.
--      -> user scope Branch/BU thấy cả hồ sơ của chi nhánh/BU khác trong cùng pháp nhân (list) trong khi
--         detail (0083) trả rỗng; user inactive vẫn nhận dữ liệu.
--      Sửa: lọc TỪNG dòng qua fn_Security_HasRowScopePermission(admission.application.view, LE/BU/Branch
--      của hồ sơ) — cùng helper với sp_Admission_Application_GetDetailById. TotalCount dùng cùng bộ lọc.
--      Tham số và cột kết quả giữ nguyên.
--   2. sp_Party_GetPaged (0008): chỉ hỗ trợ scope Global / LegalEntity (qua Party_PartyRoles)
--      -> user scope BU / Branch không thấy Party nào. Sửa: scope của Party = Std_StudentProfiles
--      (LE / BU hiệu lực / Branch) ∪ Party_PartyRoles active (LE) — giống sp_Party_Student_GetDetailById
--      (0083) — kiểm tra bằng fn_Security_HasRowScopePermission(party.profile.view). Global/ADMINISTRATORS
--      (user active) vẫn thấy toàn bộ Party (kể cả Party chưa có role). Tham số / cột / cách trả
--      PrimaryEmail / PrimaryPhone giữ nguyên như 0008 (không thay đổi hành vi PII trong migration này).
--   3. sp_Student_Directory_GetPagedList (bản mới nhất: 0083): thêm tham số CUỐI tuỳ chọn
--      @PartyIdsCsv NVARCHAR(MAX) = NULL để CheckQualityAsync lọc đúng danh sách chọn tại SQL
--      (trước đây duyệt tối đa 10 trang x 100 theo CompletenessScore -> ID ngoài 1.000 dòng đầu bị bỏ).
--      Khi có @PartyIdsCsv: PageSize tối đa 1.000 (mặc định giữ 100). Phần còn lại NGUYÊN VĂN 0083;
--      phát hiện trùng lặp vẫn tính trên toàn phạm vi (không đổi ngữ nghĩa DuplicateSeverity).
--   Idempotent: CREATE OR ALTER.
-- =========================================================================
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- =========================================================================
-- 1. sp_Admission_Application_GetPagedList (policy: admission.application.view)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Admission_Application_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @TargetMarket NVARCHAR(100) = NULL,
    @IntakeTerm NVARCHAR(50) = NULL,
    @Status NVARCHAR(50) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @StudentPartyId UNIQUEIDENTIFIER = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @SortBy NVARCHAR(50) = 'CreatedAtUtc',
    @SortOrder NVARCHAR(4) = 'DESC',
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    -- FAIL-CLOSED: bắt buộc @CurrentUserId
    IF @CurrentUserId IS NULL
    BEGIN
        SET @TotalCount = 0;
        SELECT TOP 0
            CAST(NULL AS UNIQUEIDENTIFIER) AS [Id],
            CAST(NULL AS NVARCHAR(50)) AS [ApplicationCode],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [StudentPartyId],
            CAST(NULL AS NVARCHAR(150)) AS [StudentName],
            CAST(NULL AS NVARCHAR(50)) AS [StudentCode],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [LegalEntityId],
            CAST(NULL AS NVARCHAR(150)) AS [LegalEntityName],
            CAST(NULL AS NVARCHAR(100)) AS [TargetMarket],
            CAST(NULL AS NVARCHAR(50)) AS [IntakeTerm],
            CAST(NULL AS NVARCHAR(200)) AS [ProgramName],
            CAST(NULL AS NVARCHAR(50)) AS [Status],
            CAST(NULL AS UNIQUEIDENTIFIER) AS [AssignedUserId],
            CAST(NULL AS NVARCHAR(150)) AS [AssignedUserName],
            CAST(0 AS INT) AS [TotalChecklistItems],
            CAST(0 AS INT) AS [VerifiedChecklistItems],
            CAST(NULL AS DATETIME2(7)) AS [CreatedAtUtc],
            CAST(0 AS INT) AS [TotalCount];
        RETURN;
    END;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');

    -- Global / ADMINISTRATORS (user active) -> bỏ qua kiểm tra từng dòng (helper với scope NULL chỉ trả 1
    -- khi có membership Global hoặc ADMINISTRATORS).
    DECLARE @HasGlobalScope BIT = 0;
    SELECT @HasGlobalScope = g.[HasPermission]
    FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'admission.application.view', NULL, NULL, NULL) g;

    SELECT a.[Id]
    INTO #VisibleApplications
    FROM [dbo].[Adm_StudentApplications] a
    JOIN [dbo].[Party_Parties] p ON p.[Id] = a.[StudentPartyId]
    JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    WHERE a.[IsDeleted] = 0
      AND (@TargetMarket IS NULL OR a.[TargetMarket] = @TargetMarket)
      AND (@IntakeTerm IS NULL OR a.[IntakeTerm] = @IntakeTerm)
      AND (@Status IS NULL OR a.[Status] = @Status)
      AND (@LegalEntityId IS NULL OR a.[LegalEntityId] = @LegalEntityId)
      AND (@StudentPartyId IS NULL OR a.[StudentPartyId] = @StudentPartyId)
      AND (
          @HasGlobalScope = 1
          OR EXISTS (
              SELECT 1
              FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'admission.application.view', a.[LegalEntityId], a.[BusinessUnitId], a.[BranchId]) sp
              WHERE sp.[HasPermission] = 1
          )
      )
      AND (
          @SearchTerm IS NULL
          OR a.[ApplicationCode] LIKE '%' + @SearchTerm + '%'
          OR a.[ProgramName] LIKE '%' + @SearchTerm + '%'
          OR p.[Code] LIKE '%' + @SearchTerm + '%'
          OR (per.[LastName] + ' ' + per.[FirstName]) LIKE '%' + @SearchTerm + '%'
      );

    SELECT @TotalCount = COUNT(1) FROM #VisibleApplications;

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
        a.[CreatedAtUtc],
        @TotalCount AS [TotalCount]
    FROM #VisibleApplications v
    JOIN [dbo].[Adm_StudentApplications] a ON a.[Id] = v.[Id]
    JOIN [dbo].[Party_Parties] p ON p.[Id] = a.[StudentPartyId]
    JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = a.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = a.[AssignedUserId]
    ORDER BY
        CASE WHEN @SortBy = 'ApplicationCode' AND @SortOrder = 'ASC' THEN a.[ApplicationCode] END ASC,
        CASE WHEN @SortBy = 'ApplicationCode' AND @SortOrder = 'DESC' THEN a.[ApplicationCode] END DESC,
        CASE WHEN @SortBy = 'CreatedAtUtc' AND @SortOrder = 'ASC' THEN a.[CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = 'CreatedAtUtc' AND @SortOrder = 'DESC' THEN a.[CreatedAtUtc] END DESC,
        a.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;

    DROP TABLE #VisibleApplications;
END;
GO

-- =========================================================================
-- 2. sp_Party_GetPaged (policy: party.profile.view) — thêm scope BusinessUnit / Branch
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Party_GetPaged]
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @PartyType NVARCHAR(20) = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @Status NVARCHAR(30) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @SortBy NVARCHAR(50) = 'CreatedAtUtc',
    @SortOrder NVARCHAR(10) = 'DESC',
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;

    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');
    SET @PartyType = NULLIF(LTRIM(RTRIM(@PartyType)), '');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), '');

    -- Tập hợp Party hợp lệ theo Scope của CurrentUserId (deny-by-default)
    DECLARE @VisibleParties TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    DECLARE @HasGlobalScope BIT = 0;

    IF @CurrentUserId IS NOT NULL
    BEGIN
        -- Global / ADMINISTRATORS (user active): toàn bộ Party
        SELECT @HasGlobalScope = g.[HasPermission]
        FROM [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.profile.view', NULL, NULL, NULL) g;

        IF @HasGlobalScope = 1
        BEGIN
            INSERT INTO @VisibleParties ([Id])
            SELECT p.[Id] FROM [dbo].[Party_Parties] p WHERE p.[IsDeleted] = 0;
        END
        ELSE
        BEGIN
            -- Scope của Party = Std_StudentProfiles (LE / BU hiệu lực / Branch) ∪ Party_PartyRoles active (LE)
            ;WITH RowScopes AS (
                SELECT
                    prof.[PartyId],
                    prof.[LegalEntityId],
                    COALESCE(prof.[BusinessUnitId], br.[BusinessUnitId]) AS [BusinessUnitId],
                    prof.[BranchId]
                FROM [dbo].[Std_StudentProfiles] prof
                LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = prof.[BranchId]
                WHERE prof.[IsDeleted] = 0
                UNION
                SELECT pr.[PartyId], pr.[LegalEntityId], CAST(NULL AS UNIQUEIDENTIFIER), CAST(NULL AS UNIQUEIDENTIFIER)
                FROM [dbo].[Party_PartyRoles] pr
                WHERE pr.[IsActive] = 1
            )
            INSERT INTO @VisibleParties ([Id])
            SELECT DISTINCT rs.[PartyId]
            FROM RowScopes rs
            JOIN [dbo].[Party_Parties] p ON p.[Id] = rs.[PartyId] AND p.[IsDeleted] = 0
            CROSS APPLY [dbo].[fn_Security_HasRowScopePermission](@CurrentUserId, N'party.profile.view', rs.[LegalEntityId], rs.[BusinessUnitId], rs.[BranchId]) sp
            WHERE sp.[HasPermission] = 1;
        END;
    END;

    -- Tính tổng số bản ghi
    SELECT @TotalCount = COUNT(1)
    FROM [dbo].[Party_Parties] p
    JOIN @VisibleParties visible ON visible.[Id] = p.[Id]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[Party_OrganizationParties] org ON org.[PartyId] = p.[Id]
    WHERE (@PartyType IS NULL OR p.[PartyType] = @PartyType)
      AND (@Status IS NULL OR p.[Status] = @Status)
      AND (@LegalEntityId IS NULL OR EXISTS (
          SELECT 1 FROM [dbo].[Party_PartyRoles] pr
          WHERE pr.[PartyId] = p.[Id] AND pr.[LegalEntityId] = @LegalEntityId AND pr.[IsActive] = 1
      ))
      AND (
          @SearchTerm IS NULL
          OR p.[Code] LIKE '%' + @SearchTerm + '%'
          OR per.[FirstName] LIKE '%' + @SearchTerm + '%'
          OR per.[LastName] LIKE '%' + @SearchTerm + '%'
          OR (per.[LastName] + ' ' + per.[FirstName]) LIKE '%' + @SearchTerm + '%'
          OR org.[CompanyName] LIKE '%' + @SearchTerm + '%'
          OR org.[TradingName] LIKE '%' + @SearchTerm + '%'
          OR org.[TaxId] LIKE '%' + @SearchTerm + '%'
          OR EXISTS (
              SELECT 1 FROM [dbo].[Party_PartyContactMethods] cm
              WHERE cm.[PartyId] = p.[Id] AND cm.[Value] LIKE '%' + @SearchTerm + '%'
          )
      );

    -- Trả về dữ liệu phân trang
    SELECT
        p.[Id],
        p.[PartyType],
        p.[Code],
        CASE
            WHEN p.[PartyType] = 'Person' THEN LTRIM(RTRIM(CONCAT(per.[LastName], ' ', per.[FirstName])))
            ELSE org.[CompanyName]
        END AS [DisplayName],
        p.[Status],
        (
            SELECT TOP 1 cm.[Value]
            FROM [dbo].[Party_PartyContactMethods] cm
            WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Email'
            ORDER BY cm.[IsPrimary] DESC, cm.[CreatedAtUtc] ASC
        ) AS [PrimaryEmail],
        (
            SELECT TOP 1 cm.[Value]
            FROM [dbo].[Party_PartyContactMethods] cm
            WHERE cm.[PartyId] = p.[Id] AND cm.[ContactType] = 'Phone'
            ORDER BY cm.[IsPrimary] DESC, cm.[CreatedAtUtc] ASC
        ) AS [PrimaryPhone],
        (
            SELECT COUNT(1)
            FROM [dbo].[Party_PartyRoles] pr
            WHERE pr.[PartyId] = p.[Id] AND pr.[IsActive] = 1
        ) AS [RoleCount],
        p.[CreatedAtUtc],
        p.[UpdatedAtUtc],
        p.[RowVersion]
    FROM [dbo].[Party_Parties] p
    JOIN @VisibleParties visible ON visible.[Id] = p.[Id]
    LEFT JOIN [dbo].[Party_Persons] per ON per.[PartyId] = p.[Id]
    LEFT JOIN [dbo].[Party_OrganizationParties] org ON org.[PartyId] = p.[Id]
    WHERE (@PartyType IS NULL OR p.[PartyType] = @PartyType)
      AND (@Status IS NULL OR p.[Status] = @Status)
      AND (@LegalEntityId IS NULL OR EXISTS (
          SELECT 1 FROM [dbo].[Party_PartyRoles] pr
          WHERE pr.[PartyId] = p.[Id] AND pr.[LegalEntityId] = @LegalEntityId AND pr.[IsActive] = 1
      ))
      AND (
          @SearchTerm IS NULL
          OR p.[Code] LIKE '%' + @SearchTerm + '%'
          OR per.[FirstName] LIKE '%' + @SearchTerm + '%'
          OR per.[LastName] LIKE '%' + @SearchTerm + '%'
          OR (per.[LastName] + ' ' + per.[FirstName]) LIKE '%' + @SearchTerm + '%'
          OR org.[CompanyName] LIKE '%' + @SearchTerm + '%'
          OR org.[TradingName] LIKE '%' + @SearchTerm + '%'
          OR org.[TaxId] LIKE '%' + @SearchTerm + '%'
          OR EXISTS (
              SELECT 1 FROM [dbo].[Party_PartyContactMethods] cm
              WHERE cm.[PartyId] = p.[Id] AND cm.[Value] LIKE '%' + @SearchTerm + '%'
          )
      )
    ORDER BY
        CASE WHEN @SortBy = 'Code' AND @SortOrder = 'ASC' THEN p.[Code] END ASC,
        CASE WHEN @SortBy = 'Code' AND @SortOrder = 'DESC' THEN p.[Code] END DESC,
        CASE WHEN @SortBy = 'Status' AND @SortOrder = 'ASC' THEN p.[Status] END ASC,
        CASE WHEN @SortBy = 'Status' AND @SortOrder = 'DESC' THEN p.[Status] END DESC,
        CASE WHEN @SortBy = 'CreatedAtUtc' AND @SortOrder = 'ASC' THEN p.[CreatedAtUtc] END ASC,
        CASE WHEN @SortBy = 'CreatedAtUtc' AND @SortOrder = 'DESC' THEN p.[CreatedAtUtc] END DESC,
        p.[CreatedAtUtc] DESC
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- 3. sp_Student_Directory_GetPagedList — NGUYÊN VĂN 0083 + tham số cuối @PartyIdsCsv (đánh dấu [0084])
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
    @VisaResult NVARCHAR(20) = NULL,
    @PartyIdsCsv NVARCHAR(MAX) = NULL -- [0084] lọc theo danh sách PartyId chọn tường minh (CheckQualityAsync)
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
    SET @PartyIdsCsv = NULLIF(LTRIM(RTRIM(@PartyIdsCsv)), N''); -- [0084]
    IF @PageSize > CASE WHEN @PartyIdsCsv IS NOT NULL THEN 1000 ELSE 100 END
        SET @PageSize = CASE WHEN @PartyIdsCsv IS NOT NULL THEN 1000 ELSE 100 END; -- [0084]
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), N'');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Gender = NULLIF(LTRIM(RTRIM(@Gender)), N'');
    SET @DataQualityFilter = NULLIF(LTRIM(RTRIM(@DataQualityFilter)), N'');
    IF @SortOrder IS NULL OR UPPER(@SortOrder) <> N'DESC' SET @SortOrder = N'ASC';
    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;

    -- [0084] Danh sách PartyId chọn tường minh (chỉ thu hẹp; phạm vi quyền vẫn do fn_Student_Directory_ScopedStudents)
    DECLARE @TargetIds TABLE ([PartyId] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @PartyIdsCsv IS NOT NULL
    BEGIN
        INSERT INTO @TargetIds ([PartyId])
        SELECT DISTINCT TRY_CAST(LTRIM(RTRIM([value])) AS UNIQUEIDENTIFIER)
        FROM STRING_SPLIT(@PartyIdsCsv, ',')
        WHERE TRY_CAST(LTRIM(RTRIM([value])) AS UNIQUEIDENTIFIER) IS NOT NULL;
    END;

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
      AND (@PartyIdsCsv IS NULL OR s.[PartyId] IN (SELECT [PartyId] FROM @TargetIds)) -- [0084]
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
