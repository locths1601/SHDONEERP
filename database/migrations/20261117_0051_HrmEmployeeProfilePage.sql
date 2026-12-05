-- =========================================================================
-- MIGRATION: 20261117_0051_HrmEmployeeProfilePage.sql
-- Module: HRM — E4 (Trang hồ sơ & tiếp nhận mới)
-- Nguồn nghiệp vụ: docs/hrm/HRM_EMPLOYEE_RECORD_SPEC_V1.md mục 9.1, 9.2, 9.3, 9.4 (UX-06, UX-08, UX-10)
-- Mô tả:
--   1. Lịch sử từng ô trên hồ sơ (giá trị cũ, ai sửa, ngày nào, lý do) — Hrm_EmployeeFieldChanges.
--   2. Thẻ "Gia đình & người phụ thuộc" (giảm trừ gia cảnh ⚖️) và "Trình độ".
--   3. Bản nháp tiếp nhận lưu ở máy chủ (không lưu CCCD / SĐT trong trình duyệt), chỉ người tạo thấy.
--   4. SP: trang hồ sơ (tab Lý lịch), lịch sử một ô; danh sách nhân sự tìm không dấu theo tên / mã / SĐT / CCCD,
--      chip lọc nhanh (HĐ sắp hết hạn, sắp hết thử việc, HĐ chưa ký / chưa có HĐ, chờ duyệt) và nhãn nhắc việc trên dòng.
-- Safety: Idempotent, không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

-- =========================================================================
-- PHẦN 1: BẢNG
-- =========================================================================
IF OBJECT_ID('dbo.Hrm_EmployeeFieldChanges', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_EmployeeFieldChanges] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_EmployeeFieldChanges_Id DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [FieldKey] NVARCHAR(100) NOT NULL,
        [FieldLabel] NVARCHAR(200) NOT NULL,
        [OldValue] NVARCHAR(500) NULL,
        [NewValue] NVARCHAR(500) NULL,
        [ReasonCode] NVARCHAR(30) NULL,
        [ReasonNote] NVARCHAR(500) NULL,
        [IsSensitive] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeFieldChanges_IsSensitive DEFAULT 0,
        [ChangedByUserId] UNIQUEIDENTIFIER NULL,
        [ChangedByName] NVARCHAR(200) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT DF_Hrm_EmployeeFieldChanges_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_EmployeeFieldChanges] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_EmployeeFieldChanges_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id])
    );
    CREATE NONCLUSTERED INDEX [IX_Hrm_EmployeeFieldChanges_Employee_Field]
        ON [dbo].[Hrm_EmployeeFieldChanges] ([EmployeeId], [FieldKey], [CreatedAtUtc] DESC);
END;
GO

IF OBJECT_ID('dbo.Hrm_EmployeeDependents', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_EmployeeDependents] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_EmployeeDependents_Id DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [FullName] NVARCHAR(200) NOT NULL,
        [Relationship] NVARCHAR(30) NOT NULL,          -- FATHER / MOTHER / SPOUSE / CHILD / SIBLING / OTHER
        [DateOfBirth] DATE NULL,
        [CitizenId] NVARCHAR(50) NULL,
        [PhoneNumber] NVARCHAR(50) NULL,
        [IsTaxDependent] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeDependents_IsTaxDependent DEFAULT 0,
        [TaxDependentFrom] DATE NULL,
        [TaxDependentTo] DATE NULL,
        [Notes] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT DF_Hrm_EmployeeDependents_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_EmployeeDependents] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_EmployeeDependents_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [CK_Hrm_EmployeeDependents_Relationship] CHECK ([Relationship] IN ('FATHER', 'MOTHER', 'SPOUSE', 'CHILD', 'SIBLING', 'OTHER'))
    );
    CREATE NONCLUSTERED INDEX [IX_Hrm_EmployeeDependents_Employee] ON [dbo].[Hrm_EmployeeDependents] ([EmployeeId]);
END;
GO

IF OBJECT_ID('dbo.Hrm_EmployeeEducations', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_EmployeeEducations] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_EmployeeEducations_Id DEFAULT NEWSEQUENTIALID(),
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [Level] NVARCHAR(30) NOT NULL,                 -- HIGH_SCHOOL / VOCATIONAL / COLLEGE / BACHELOR / MASTER / DOCTOR / CERTIFICATE
        [Title] NVARCHAR(200) NULL,
        [Major] NVARCHAR(200) NULL,
        [School] NVARCHAR(200) NULL,
        [GraduationYear] INT NULL,
        [Classification] NVARCHAR(50) NULL,
        [IsHighest] BIT NOT NULL CONSTRAINT DF_Hrm_EmployeeEducations_IsHighest DEFAULT 0,
        [Notes] NVARCHAR(500) NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT DF_Hrm_EmployeeEducations_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_EmployeeEducations] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_EmployeeEducations_Employee] FOREIGN KEY ([EmployeeId]) REFERENCES [dbo].[Hrm_Employees] ([Id]),
        CONSTRAINT [CK_Hrm_EmployeeEducations_Level] CHECK ([Level] IN ('HIGH_SCHOOL', 'VOCATIONAL', 'COLLEGE', 'BACHELOR', 'MASTER', 'DOCTOR', 'CERTIFICATE'))
    );
    CREATE NONCLUSTERED INDEX [IX_Hrm_EmployeeEducations_Employee] ON [dbo].[Hrm_EmployeeEducations] ([EmployeeId]);
END;
GO

IF OBJECT_ID('dbo.Hrm_OnboardingDrafts', 'U') IS NULL
BEGIN
    CREATE TABLE [dbo].[Hrm_OnboardingDrafts] (
        [Id] UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_Hrm_OnboardingDrafts_Id DEFAULT NEWSEQUENTIALID(),
        [OwnerUserId] UNIQUEIDENTIFIER NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NULL,
        [DisplayName] NVARCHAR(200) NOT NULL,
        [PayloadJson] NVARCHAR(MAX) NOT NULL,
        [CreatedAtUtc] DATETIME2 NOT NULL CONSTRAINT DF_Hrm_OnboardingDrafts_CreatedAtUtc DEFAULT SYSUTCDATETIME(),
        [UpdatedAtUtc] DATETIME2 NULL,
        [RowVersion] ROWVERSION NOT NULL,
        CONSTRAINT [PK_Hrm_OnboardingDrafts] PRIMARY KEY CLUSTERED ([Id]),
        CONSTRAINT [FK_Hrm_OnboardingDrafts_Owner] FOREIGN KEY ([OwnerUserId]) REFERENCES [dbo].[Identity_Users] ([Id]),
        CONSTRAINT [FK_Hrm_OnboardingDrafts_LegalEntity] FOREIGN KEY ([LegalEntityId]) REFERENCES [dbo].[Org_LegalEntities] ([Id])
    );
    CREATE NONCLUSTERED INDEX [IX_Hrm_OnboardingDrafts_Owner] ON [dbo].[Hrm_OnboardingDrafts] ([OwnerUserId], [UpdatedAtUtc] DESC);
END;
GO

-- =========================================================================
-- PHẦN 2: SP TRANG HỒ SƠ — TAB LÝ LỊCH
-- Result sets: (1) thông tin cá nhân + liên hệ + nhận lead, (2) CCCD (đang hiệu lực và đã hết hiệu lực),
--              (3) địa chỉ / liên hệ khẩn cấp, (4) gia đình & người phụ thuộc, (5) trình độ, (6) các ô có lịch sử.
-- Che thông tin nhạy cảm theo quyền ở service.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetProfile]
    @EmployeeId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        e.[Id] AS [EmployeeId], e.[EmployeeCode], e.[LegalEntityId], e.[PartyId],
        p.[FirstName], p.[LastName], LTRIM(RTRIM(CONCAT(p.[LastName], N' ', p.[FirstName]))) AS [FullName],
        p.[DateOfBirth], p.[Gender], p.[Nationality],
        idn.[IdentificationNumber] AS [CitizenId], idn.[IssueDate] AS [CitizenIdIssueDate], idn.[IssuingAuthority] AS [CitizenIdIssuingAuthority],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm
          WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Phone' AND cm.[IsPrimary] = 1 ORDER BY cm.[CreatedAtUtc] DESC) AS [PhoneNumber],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm
          WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Email' AND cm.[IsPrimary] = 1 ORDER BY cm.[CreatedAtUtc] DESC) AS [Email],
        e.[IsSalesman], e.[MaxActiveLeads], e.[IsAutoLeadAssigned], e.[Notes],
        e.[RowVersion]
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    OUTER APPLY (SELECT TOP 1 i.[IdentificationNumber], i.[IssueDate], i.[IssuingAuthority]
                 FROM [dbo].[Party_PartyIdentifications] i
                 WHERE i.[PartyId] = e.[PartyId] AND i.[IdentificationType] = 'CitizenId' AND i.[IsActive] = 1
                 ORDER BY i.[CreatedAtUtc] DESC) idn
    WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0;

    SELECT i.[Id], i.[IdentificationNumber] AS [Number], i.[IssueDate], i.[IssuingAuthority], i.[IsActive], i.[CreatedAtUtc]
    FROM [dbo].[Party_PartyIdentifications] i
    JOIN [dbo].[Hrm_Employees] e ON e.[PartyId] = i.[PartyId]
    WHERE e.[Id] = @EmployeeId AND i.[IdentificationType] = 'CitizenId'
    ORDER BY i.[IsActive] DESC, i.[CreatedAtUtc] DESC;

    SELECT a.[Id], a.[AddressType], a.[ProvinceUnitId], prov.[Name] AS [ProvinceName], a.[WardUnitId], ward.[Name] AS [WardName],
           a.[AddressLine], a.[ContactPersonName], a.[ContactPhoneNumber], a.[Relationship], a.[IsPrimary],
           COALESCE(a.[UpdatedAtUtc], a.[CreatedAtUtc]) AS [UpdatedAtUtc]
    FROM [dbo].[Hrm_EmployeeAddresses] a
    OUTER APPLY (SELECT TOP 1 v.[Name] FROM [dbo].[System_GeographyUnitVersions] v
                 WHERE v.[UnitId] = a.[ProvinceUnitId] ORDER BY v.[EffectiveFromUtc] DESC, v.[VersionNo] DESC) prov
    OUTER APPLY (SELECT TOP 1 v.[Name] FROM [dbo].[System_GeographyUnitVersions] v
                 WHERE v.[UnitId] = a.[WardUnitId] ORDER BY v.[EffectiveFromUtc] DESC, v.[VersionNo] DESC) ward
    WHERE a.[EmployeeId] = @EmployeeId
    ORDER BY CASE a.[AddressType] WHEN 'PermanentResidence' THEN 1 WHEN 'TemporaryResidence' THEN 2 WHEN 'CurrentContact' THEN 3 ELSE 4 END,
             a.[IsPrimary] DESC, a.[CreatedAtUtc];

    SELECT d.[Id], d.[FullName], d.[Relationship], d.[DateOfBirth], d.[CitizenId], d.[PhoneNumber], d.[IsTaxDependent],
           d.[TaxDependentFrom], d.[TaxDependentTo], d.[Notes]
    FROM [dbo].[Hrm_EmployeeDependents] d
    WHERE d.[EmployeeId] = @EmployeeId
    ORDER BY CASE d.[Relationship] WHEN 'SPOUSE' THEN 1 WHEN 'CHILD' THEN 2 WHEN 'FATHER' THEN 3 WHEN 'MOTHER' THEN 4 ELSE 5 END,
             d.[DateOfBirth], d.[CreatedAtUtc];

    SELECT x.[Id], x.[Level], x.[Title], x.[Major], x.[School], x.[GraduationYear], x.[Classification], x.[IsHighest], x.[Notes]
    FROM [dbo].[Hrm_EmployeeEducations] x
    WHERE x.[EmployeeId] = @EmployeeId
    ORDER BY x.[IsHighest] DESC, x.[GraduationYear] DESC, x.[CreatedAtUtc] DESC;

    SELECT h.[FieldKey], COUNT(1) AS [ChangeCount], MAX(h.[CreatedAtUtc]) AS [LastChangedAtUtc]
    FROM [dbo].[Hrm_EmployeeFieldChanges] h
    WHERE h.[EmployeeId] = @EmployeeId
    GROUP BY h.[FieldKey];
END;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetFieldHistory]
    @EmployeeId UNIQUEIDENTIFIER,
    @FieldKey NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @FieldKey = NULLIF(LTRIM(RTRIM(@FieldKey)), N'');

    SELECT TOP (200) h.[Id], h.[FieldKey], h.[FieldLabel], h.[OldValue], h.[NewValue], h.[ReasonCode], h.[ReasonNote],
           h.[IsSensitive], h.[ChangedByUserId], COALESCE(h.[ChangedByName], u.[Username]) AS [ChangedByName], h.[CreatedAtUtc]
    FROM [dbo].[Hrm_EmployeeFieldChanges] h
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = h.[ChangedByUserId]
    WHERE h.[EmployeeId] = @EmployeeId
      AND (@FieldKey IS NULL OR h.[FieldKey] = @FieldKey OR h.[FieldKey] LIKE @FieldKey + N'.%')
    ORDER BY h.[CreatedAtUtc] DESC;
END;
GO

-- =========================================================================
-- PHẦN 3: DANH SÁCH NHÂN SỰ (mục 9.3)
--   - Một ô tìm: tên (không dấu cũng được), mã NV, SĐT, CCCD, chức danh, phòng ban.
--   - Chip lọc nhanh @QuickFilter: ContractExpiring / ProbationEnding / ContractIssue (HĐ chưa ký, chưa có HĐ) / PendingAction.
--   - Mỗi dòng có AlertKinds (nhãn nhắc việc) và PendingActionCount.
-- Nhãn nhắc việc dùng lại đúng logic "Việc cần làm hôm nay" (sp_Hrm_Todo_GetList) để hai màn luôn khớp nhau.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Hrm_Employee_GetPagedList]
    @SearchTerm NVARCHAR(100) = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @Department NVARCHAR(100) = NULL,
    @EmployeeRoleType NVARCHAR(50) = NULL,
    @Status NVARCHAR(30) = NULL,
    @IsSalesman BIT = NULL,
    @QuickFilter NVARCHAR(30) = NULL,
    @SortBy NVARCHAR(50) = 'CreatedAtUtc',
    @SortOrder NVARCHAR(10) = 'DESC',
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @SearchTerm = NULLIF(LTRIM(RTRIM(@SearchTerm)), '');
    SET @Department = NULLIF(LTRIM(RTRIM(@Department)), '');
    SET @EmployeeRoleType = NULLIF(LTRIM(RTRIM(@EmployeeRoleType)), '');
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), '');
    SET @QuickFilter = NULLIF(LTRIM(RTRIM(@QuickFilter)), '');

    DECLARE @Offset INT = (@PageNumber - 1) * @PageSize;
    DECLARE @nName NVARCHAR(400) = [dbo].[fn_Party_NormalizeName](@SearchTerm);
    DECLARE @nPhone NVARCHAR(250) = [dbo].[fn_Party_NormalizePhone](@SearchTerm);
    DECLARE @nId NVARCHAR(100) = [dbo].[fn_Party_NormalizeIdNumber](@SearchTerm);
    -- SĐT / CCCD chỉ so khi chuỗi tìm toàn chữ số (tránh "an" khớp mọi số điện thoại)
    IF @nPhone IS NOT NULL AND (@nPhone LIKE N'%[^0-9]%' OR LEN(@nPhone) < 3) SET @nPhone = NULL;
    IF @nId IS NOT NULL AND LEN(@nId) < 3 SET @nId = NULL;

    CREATE TABLE #todo (
        [Kind] NVARCHAR(30), [LegalEntityId] UNIQUEIDENTIFIER, [LegalEntityName] NVARCHAR(400), [EmployeeId] UNIQUEIDENTIFIER,
        [EmployeeCode] NVARCHAR(100), [EmployeeName] NVARCHAR(400), [Department] NVARCHAR(400), [EmploymentId] UNIQUEIDENTIFIER,
        [DueDate] DATE NULL, [ContractId] UNIQUEIDENTIFIER NULL, [ContractNumber] NVARCHAR(200) NULL, [ContractType] NVARCHAR(100) NULL,
        [DaysLeft] INT NULL
    );
    INSERT INTO #todo EXEC [dbo].[sp_Hrm_Todo_GetList] @LegalEntityId = @LegalEntityId;

    SELECT e.[Id], e.[CreatedAtUtc]
    INTO #f
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    WHERE e.[IsDeleted] = 0
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@BranchId IS NULL OR e.[BranchId] = @BranchId)
      AND (@Department IS NULL OR e.[Department] = @Department)
      AND (@EmployeeRoleType IS NULL OR e.[EmployeeRoleType] = @EmployeeRoleType)
      AND (@Status IS NULL OR e.[Status] = @Status)
      AND (@IsSalesman IS NULL OR e.[IsSalesman] = @IsSalesman)
      AND (
          @SearchTerm IS NULL
          OR e.[EmployeeCode] LIKE N'%' + @SearchTerm + N'%'
          OR p.[NormalizedFullName] LIKE N'%' + @nName + N'%'
          OR e.[JobTitle] LIKE N'%' + @SearchTerm + N'%'
          OR e.[Department] LIKE N'%' + @SearchTerm + N'%'
          OR (@nPhone IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Party_PartyContactMethods] cm
                WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = N'Phone' AND cm.[NormalizedValue] LIKE N'%' + @nPhone + N'%'))
          OR (@nId IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Party_PartyIdentifications] i
                WHERE i.[PartyId] = e.[PartyId] AND i.[IsActive] = 1 AND i.[NormalizedNumber] LIKE @nId + N'%'))
      )
      AND (
          @QuickFilter IS NULL
          OR (@QuickFilter = N'ContractExpiring' AND EXISTS (SELECT 1 FROM #todo t WHERE t.[EmployeeId] = e.[Id] AND t.[Kind] = N'ContractExpiring'))
          OR (@QuickFilter = N'ProbationEnding' AND EXISTS (SELECT 1 FROM #todo t WHERE t.[EmployeeId] = e.[Id] AND t.[Kind] = N'ProbationEnding'))
          OR (@QuickFilter = N'ContractIssue' AND EXISTS (SELECT 1 FROM #todo t WHERE t.[EmployeeId] = e.[Id] AND t.[Kind] IN (N'ContractUnsigned', N'NoContract')))
          OR (@QuickFilter = N'PendingAction' AND EXISTS (SELECT 1 FROM [dbo].[Hrm_HrActions] a WHERE a.[EmployeeId] = e.[Id] AND a.[Status] = N'Submitted'))
      );

    SELECT @TotalCount = COUNT(1) FROM #f;

    SELECT
        e.[Id],
        e.[EmployeeCode],
        e.[PartyId],
        e.[UserId],
        u.[Username],
        u.[IsActive] AS [IsUserActive],
        p.[FirstName],
        p.[LastName],
        LTRIM(RTRIM(CONCAT(p.[LastName], ' ', p.[FirstName]))) AS [FullName],
        p.[DateOfBirth],
        p.[Gender],
        p.[Nationality],
        e.[LegalEntityId],
        le.[Name] AS [LegalEntityName],
        le.[Code] AS [LegalEntityCode],
        e.[BusinessUnitId],
        bu.[Name] AS [BusinessUnitName],
        e.[BranchId],
        br.[Name] AS [BranchName],
        br.[Code] AS [BranchCode],
        e.[Department],
        e.[PositionId],
        e.[JobTitle],
        e.[JobGradeId],
        e.[EmployeeRoleType],
        e.[EmploymentType],
        e.[DirectManagerEmployeeId],
        LTRIM(RTRIM(CONCAT(mp.[LastName], ' ', mp.[FirstName]))) AS [DirectManagerFullName],
        e.[JoinedDate],
        e.[Status],
        e.[IsSalesman],
        e.[MaxActiveLeads],
        e.[IsAutoLeadAssigned],
        e.[Notes],
        e.[CreatedAtUtc],
        e.[UpdatedAtUtc],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Email' ORDER BY cm.[IsPrimary] DESC) AS [Email],
        (SELECT TOP 1 cm.[Value] FROM [dbo].[Party_PartyContactMethods] cm WHERE cm.[PartyId] = e.[PartyId] AND cm.[ContactType] = 'Phone' ORDER BY cm.[IsPrimary] DESC) AS [PhoneNumber],
        (SELECT TOP 1 iden.[IdentificationNumber] FROM [dbo].[Party_PartyIdentifications] iden
          WHERE iden.[PartyId] = e.[PartyId] AND iden.[IdentificationType] = 'CitizenId' ORDER BY iden.[IsActive] DESC, iden.[CreatedAtUtc] DESC) AS [CitizenId],
        (SELECT STRING_AGG(k.[Kind], N',') FROM (SELECT DISTINCT t.[Kind] FROM #todo t WHERE t.[EmployeeId] = e.[Id]) k) AS [AlertKinds],
        (SELECT MIN(t.[DaysLeft]) FROM #todo t WHERE t.[EmployeeId] = e.[Id] AND t.[Kind] IN (N'ContractExpiring', N'ProbationEnding')) AS [AlertDaysLeft],
        (SELECT COUNT(1) FROM [dbo].[Hrm_HrActions] a WHERE a.[EmployeeId] = e.[Id] AND a.[Status] = N'Submitted') AS [PendingActionCount]
    FROM #f f
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = f.[Id]
    JOIN [dbo].[Party_Persons] p ON p.[PartyId] = e.[PartyId]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Org_BusinessUnits] bu ON bu.[Id] = e.[BusinessUnitId]
    LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = e.[BranchId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = e.[UserId]
    LEFT JOIN [dbo].[Hrm_Employees] me ON me.[Id] = e.[DirectManagerEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] mp ON mp.[PartyId] = me.[PartyId]
    ORDER BY
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'EmployeeCode' THEN e.[EmployeeCode] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'EmployeeCode' THEN e.[EmployeeCode] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'FullName' THEN LTRIM(RTRIM(CONCAT(p.[LastName], ' ', p.[FirstName]))) END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'FullName' THEN LTRIM(RTRIM(CONCAT(p.[LastName], ' ', p.[FirstName]))) END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'Department' THEN e.[Department] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'Department' THEN e.[Department] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'JobTitle' THEN e.[JobTitle] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'JobTitle' THEN e.[JobTitle] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'Status' THEN e.[Status] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'Status' THEN e.[Status] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND @SortBy = 'JoinedDate' THEN e.[JoinedDate] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND @SortBy = 'JoinedDate' THEN e.[JoinedDate] END DESC,
        CASE WHEN @SortOrder = 'ASC' AND (@SortBy IS NULL OR @SortBy = 'CreatedAtUtc') THEN e.[CreatedAtUtc] END ASC,
        CASE WHEN @SortOrder = 'DESC' AND (@SortBy IS NULL OR @SortBy = 'CreatedAtUtc') THEN e.[CreatedAtUtc] END DESC,
        e.[CreatedAtUtc] DESC
    OFFSET @Offset ROWS
    FETCH NEXT @PageSize ROWS ONLY;
END;
GO

PRINT '--- Migration 20261117_0051 completed ---';
GO
