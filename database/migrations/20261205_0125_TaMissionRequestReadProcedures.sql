-- =========================================================================
-- MIGRATION: 20261205_0125_TaMissionRequestReadProcedures.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T22 — đơn công tác / làm việc từ xa)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4, §6, §7 (Đơn)
-- Mô tả:
--   1. fn_Ta_MissionRequest_List — một dòng / đơn công tác kèm tên nhân viên, người duyệt, người quyết định và tổng của
--      các khoảng (giờ đầu, giờ cuối, tổng phút, số ngày công).
--   2. sp_Ta_MissionRequest_GetPaged — danh sách cho HR, chỉ pháp nhân có quyền ta.mission_request.view.
--   3. sp_Ta_MissionRequest_GetById — chi tiết + khoảng công tác + lịch sử duyệt (3 result set), có kiểm quyền xem.
--   4. Q-PERM-2 (mặc định đã áp, TBD — như đơn nghỉ ở 0112): nhóm quyền đang có quyền HR của đơn công tác được cấp thêm
--      hrm.employee.view để mở được ô chọn nhân viên. Chỉ cấp cho nhóm có quyền tại thời điểm chạy.
--   Quy trình duyệt TA_MISSION_REQUEST_APPROVAL đã có từ 0112. Hộp chờ duyệt, "đơn của tôi" và tệp đính kèm: 0126.
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0098 (Ta_MissionRequests*), 0010 (Wf_*), 0099 (quyền ta.*).
-- Phạm vi: @CurrentUserId NULL / tài khoản Inactive → không trả dữ liệu (fail-closed).
-- Safety: Idempotent (CREATE OR ALTER, NOT EXISTS), không NOLOCK, không dynamic SQL; sắp xếp theo whitelist.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0125: TA mission request read procedures ---';
GO

-- =========================================================================
-- PHẦN 1: nguồn dòng dùng chung
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_MissionRequest_List] ()
RETURNS TABLE
AS
RETURN
    SELECT r.[Id], r.[EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[Department], e.[UserId] AS [EmployeeUserId],
           r.[LegalEntityId], le.[Name] AS [LegalEntityName],
           r.[MissionKind], r.[Unit], r.[FromDate], r.[ToDate],
           iv.[StartAt], iv.[EndAt], ISNULL(iv.[TotalMinutes], 0) AS [TotalMinutes], ISNULL(iv.[DayCount], 0) AS [DayCount],
           r.[Location], r.[CountryCode], r.[Purpose], r.[EstimatedCost], r.[CurrencyCode], r.[ContactName], r.[ContactPhone],
           r.[Status], r.[SubmittedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], du.[FullName] AS [DecidedByName], r.[DecisionNote],
           r.[WorkflowInstanceId], wi.[Status] AS [WorkflowStatus], wi.[AssignedUserId] AS [WorkflowAssignedUserId],
           -- Người duyệt đang được giao: chỉ có nghĩa khi đơn còn chờ duyệt.
           CASE WHEN r.[Status] = N'Submitted' THEN wi.[AssignedUserId] END AS [ApproverUserId],
           CASE WHEN r.[Status] = N'Submitted' THEN au.[FullName] END AS [ApproverName],
           r.[AttachmentDocumentIdsJson], r.[CreatedByUserId], cu.[FullName] AS [CreatedByName],
           r.[CreatedAtUtc], r.[RowVersion]
    FROM [dbo].[Ta_MissionRequests] r
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = r.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    LEFT JOIN [dbo].[Wf_Instances] wi ON wi.[Id] = r.[WorkflowInstanceId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = wi.[AssignedUserId]
    LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = r.[DecidedByUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = r.[CreatedByUserId]
    OUTER APPLY (SELECT MIN(i.[StartAt]) AS [StartAt], MAX(i.[EndAt]) AS [EndAt],
                        SUM(i.[Minutes]) AS [TotalMinutes], COUNT(DISTINCT i.[WorkDate]) AS [DayCount]
                 FROM [dbo].[Ta_MissionRequestIntervals] i
                 WHERE i.[MissionRequestId] = r.[Id]) iv;
GO

-- =========================================================================
-- PHẦN 2: danh sách cho HR
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_MissionRequest_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @MissionKind NVARCHAR(20) = NULL,
    @Status NVARCHAR(20) = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    -- Sắp xếp theo whitelist (không ghép chuỗi SQL); cột lạ / bỏ trống → đơn mới nhất trước.
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    SELECT r.* INTO #rows
    FROM [dbo].[fn_Ta_MissionRequest_List]() r
    WHERE r.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.mission_request.view') s)
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (@EmployeeId IS NULL OR r.[EmployeeId] = @EmployeeId)
      AND (@MissionKind IS NULL OR r.[MissionKind] = @MissionKind)
      AND (@Status IS NULL OR r.[Status] = @Status)
      AND (@FromDate IS NULL OR r.[ToDate] >= @FromDate)
      AND (@ToDate IS NULL OR r.[FromDate] <= @ToDate)
      AND (@Search IS NULL OR r.[EmployeeCode] LIKE @Search OR r.[EmployeeName] LIKE @Search
           OR r.[Location] LIKE @Search OR r.[Purpose] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [Id], [EmployeeId], [EmployeeCode], [EmployeeName], [Department], [LegalEntityId], [LegalEntityName],
           [MissionKind], [Unit], [FromDate], [ToDate], [StartAt], [EndAt], [TotalMinutes], [DayCount],
           [Location], [CountryCode], [Purpose], [EstimatedCost], [CurrencyCode],
           [Status], [SubmittedAtUtc], [DecidedAtUtc], [DecidedByUserId], [DecidedByName],
           [DecisionNote], [ApproverUserId], [ApproverName], [CreatedAtUtc], [RowVersion]
    FROM #rows
    ORDER BY
        CASE WHEN @SortBy = N'FromDate' AND @Dir = N'ASC' THEN [FromDate] END ASC,
        CASE WHEN @SortBy = N'FromDate' AND @Dir = N'DESC' THEN [FromDate] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'MissionKind' AND @Dir = N'ASC' THEN [MissionKind] END ASC,
        CASE WHEN @SortBy = N'MissionKind' AND @Dir = N'DESC' THEN [MissionKind] END DESC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'DESC' THEN [Status] END DESC,
        CASE WHEN @SortBy = N'TotalMinutes' AND @Dir = N'ASC' THEN [TotalMinutes] END ASC,
        CASE WHEN @SortBy = N'TotalMinutes' AND @Dir = N'DESC' THEN [TotalMinutes] END DESC,
        CASE WHEN @SortBy = N'EstimatedCost' AND @Dir = N'ASC' THEN [EstimatedCost] END ASC,
        CASE WHEN @SortBy = N'EstimatedCost' AND @Dir = N'DESC' THEN [EstimatedCost] END DESC,
        CASE WHEN @SortBy = N'SubmittedAtUtc' AND @Dir = N'ASC' THEN [SubmittedAtUtc] END ASC,
        CASE WHEN @SortBy = N'SubmittedAtUtc' AND @Dir = N'DESC' THEN [SubmittedAtUtc] END DESC,
        [CreatedAtUtc] DESC, [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- PHẦN 3: chi tiết (3 result set: đơn, khoảng công tác, lịch sử duyệt)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_MissionRequest_GetById]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Id UNIQUEIDENTIFIER = NULL,
    -- 1 = đường HR (cần quyền xem tại pháp nhân của đơn); 0 = tự phục vụ (chủ đơn, người duyệt được giao, người có quyền duyệt thay).
    @AsHr BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @LegalEntityId UNIQUEIDENTIFIER, @EmployeeUserId UNIQUEIDENTIFIER, @AssignedUserId UNIQUEIDENTIFIER,
            @RequestStatus NVARCHAR(20), @WorkflowStatus NVARCHAR(30), @InstanceId UNIQUEIDENTIFIER;
    DECLARE @CanView BIT = 0, @CanCreate BIT = 0, @CanApprove BIT = 0, @Visible BIT = 0;

    SELECT @LegalEntityId = r.[LegalEntityId], @EmployeeUserId = r.[EmployeeUserId], @AssignedUserId = r.[WorkflowAssignedUserId],
           @RequestStatus = r.[Status], @WorkflowStatus = r.[WorkflowStatus], @InstanceId = r.[WorkflowInstanceId]
    FROM [dbo].[fn_Ta_MissionRequest_List]() r
    WHERE r.[Id] = @Id
      AND @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1);

    IF @LegalEntityId IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.mission_request.view') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanView = 1;
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.mission_request.create') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanCreate = 1;
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.mission_request.approve') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanApprove = 1;

        SET @Visible = CASE
            WHEN @AsHr = 1 THEN @CanView
            WHEN @EmployeeUserId = @CurrentUserId OR @AssignedUserId = @CurrentUserId OR @CanApprove = 1 THEN 1
            ELSE 0 END;
    END;

    SELECT r.[Id], r.[EmployeeId], r.[EmployeeCode], r.[EmployeeName], r.[Department], r.[LegalEntityId], r.[LegalEntityName],
           r.[MissionKind], r.[Unit], r.[FromDate], r.[ToDate], r.[StartAt], r.[EndAt], r.[TotalMinutes], r.[DayCount],
           r.[Location], r.[CountryCode], r.[Purpose], r.[EstimatedCost], r.[CurrencyCode], r.[ContactName], r.[ContactPhone],
           r.[Status], r.[SubmittedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], r.[DecidedByName],
           r.[DecisionNote], r.[ApproverUserId], r.[ApproverName], r.[CreatedByUserId], r.[CreatedByName], r.[CreatedAtUtc], r.[RowVersion],
           CASE WHEN r.[AttachmentDocumentIdsJson] IS NULL THEN 0 ELSE (SELECT COUNT(1) FROM OPENJSON(r.[AttachmentDocumentIdsJson])) END AS [AttachmentCount],
           CAST(CASE WHEN @EmployeeUserId = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [IsMine],
           CAST(CASE WHEN @RequestStatus = N'Submitted' AND @WorkflowStatus = N'Pending'
                          AND (@EmployeeUserId IS NULL OR @EmployeeUserId <> @CurrentUserId)
                          AND (@AssignedUserId = @CurrentUserId OR @CanApprove = 1) THEN 1 ELSE 0 END AS BIT) AS [CanDecide],
           @CanApprove AS [CanHrCancel],
           @CanCreate AS [CanHrSubmit]
    FROM [dbo].[fn_Ta_MissionRequest_List]() r
    WHERE r.[Id] = @Id AND @Visible = 1;

    SELECT i.[WorkDate], i.[StartAt], i.[EndAt], i.[Minutes]
    FROM [dbo].[Ta_MissionRequestIntervals] i
    WHERE i.[MissionRequestId] = @Id AND @Visible = 1
    ORDER BY i.[StartAt];

    SELECT h.[Action], h.[FromState], h.[ToState], h.[ActorUserId], u.[FullName] AS [ActorName], h.[Comments], h.[OccurredAtUtc]
    FROM [dbo].[Wf_History] h
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = h.[ActorUserId]
    WHERE h.[InstanceId] = @InstanceId AND @Visible = 1
    ORDER BY h.[OccurredAtUtc], h.[Id];
END;
GO

-- =========================================================================
-- PHẦN 4: Q-PERM-2 — nhóm HR của đơn công tác được xem danh sách nhân sự (ô chọn nhân viên)
-- =========================================================================
DECLARE @EmployeeViewId UNIQUEIDENTIFIER = (SELECT TOP (1) [Id] FROM [dbo].[Identity_Permissions] WHERE [Code] = 'hrm.employee.view');

IF @EmployeeViewId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT DISTINCT gp.[UserGroupId], @EmployeeViewId, SYSUTCDATETIME()
    FROM [dbo].[Identity_UserGroupPermissions] gp
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
    WHERE p.[Code] IN ('ta.mission_request.view', 'ta.mission_request.create', 'ta.mission_request.approve')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] x
                      WHERE x.[UserGroupId] = gp.[UserGroupId] AND x.[PermissionId] = @EmployeeViewId);
END;
GO

PRINT '--- Migration 20261205_0125 completed ---';
GO
