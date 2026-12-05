-- =========================================================================
-- MIGRATION: 20261205_0141_TaOtRequestReadProcedures.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T24 — đơn làm thêm giờ)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.1 (CompOffEnabled, OtLateRegistrationDays), §3.4 (Ta_OtRequests, TA-DEC-09), §6, §7
-- Mô tả:
--   1. fn_Ta_OtRequest_List — một dòng / đơn OT kèm tên nhân viên, người duyệt, người quyết định và số phút xin làm thêm
--      (theo khoảng giờ: EndAt − StartAt; theo số giờ: tổng ba ô × 60, làm tròn tới phút).
--   2. sp_Ta_OtRequest_GetPaged — danh sách cho HR, chỉ pháp nhân có quyền ta.ot_request.view.
--   3. sp_Ta_OtRequest_GetById — chi tiết (kèm lũy kế OT trong tháng, Q-OT-3: chỉ hiển thị, không chặn) + lịch sử duyệt
--      (2 result set), có kiểm quyền xem.
--   4. sp_Ta_OtRequest_Options_Get — lựa chọn khi lập đơn: nghỉ bù có bật không, số ngày được đăng ký bổ sung — của pháp
--      nhân của nhân viên (tự phục vụ: nhân viên của tài khoản; HR: cần ta.ot_request.create tại pháp nhân của nhân viên).
--   5. Q-PERM-2 (mặc định đã áp, TBD — như đơn nghỉ ở 0112, đơn công tác ở 0125): nhóm quyền đang có quyền HR của đơn OT
--      được cấp thêm hrm.employee.view để mở được ô chọn nhân viên. Chỉ cấp cho nhóm có quyền tại thời điểm chạy.
--   Bảng Ta_OtRequests và CHECK theo chế độ đã có từ 0098; quy trình TA_OT_REQUEST_APPROVAL từ 0112.
--   Hộp chờ duyệt và "đơn của tôi": 0142.
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0098 (Ta_OtRequests, Ta_LegalEntitySettings), 0010 (Wf_*), 0099 (quyền ta.*).
-- Phạm vi: @CurrentUserId NULL / tài khoản Inactive → không trả dữ liệu (fail-closed).
-- Safety: Idempotent (CREATE OR ALTER, NOT EXISTS), không NOLOCK, không dynamic SQL; sắp xếp theo whitelist.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0141: TA OT request read procedures ---';
GO

-- =========================================================================
-- PHẦN 1: nguồn dòng dùng chung
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_OtRequest_List] ()
RETURNS TABLE
AS
RETURN
    SELECT r.[Id], r.[EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[Department], e.[UserId] AS [EmployeeUserId],
           r.[LegalEntityId], le.[Name] AS [LegalEntityName],
           r.[WorkDate], r.[Mode], r.[StartAt], r.[EndAt], r.[BeforeNonOtHours], r.[CenterNonOtHours], r.[AfterNonOtHours],
           CASE WHEN r.[Mode] = N'TimeRange' THEN DATEDIFF(MINUTE, r.[StartAt], r.[EndAt])
                ELSE CAST(ROUND((ISNULL(r.[BeforeNonOtHours], 0) + ISNULL(r.[CenterNonOtHours], 0) + ISNULL(r.[AfterNonOtHours], 0)) * 60, 0) AS INT)
           END AS [RequestedMinutes],
           r.[Compensation], r.[IsLateRegistration], r.[Reason],
           r.[Status], r.[SubmittedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], du.[FullName] AS [DecidedByName], r.[DecisionNote],
           r.[WorkflowInstanceId], wi.[Status] AS [WorkflowStatus], wi.[AssignedUserId] AS [WorkflowAssignedUserId],
           -- Người duyệt đang được giao: chỉ có nghĩa khi đơn còn chờ duyệt.
           CASE WHEN r.[Status] = N'Submitted' THEN wi.[AssignedUserId] END AS [ApproverUserId],
           CASE WHEN r.[Status] = N'Submitted' THEN au.[FullName] END AS [ApproverName],
           r.[CreatedByUserId], cu.[FullName] AS [CreatedByName],
           r.[CreatedAtUtc], r.[RowVersion]
    FROM [dbo].[Ta_OtRequests] r
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = r.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    LEFT JOIN [dbo].[Wf_Instances] wi ON wi.[Id] = r.[WorkflowInstanceId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = wi.[AssignedUserId]
    LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = r.[DecidedByUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = r.[CreatedByUserId];
GO

-- =========================================================================
-- PHẦN 2: danh sách cho HR
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_OtRequest_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @Mode NVARCHAR(10) = NULL,
    @Compensation NVARCHAR(10) = NULL,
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
    FROM [dbo].[fn_Ta_OtRequest_List]() r
    WHERE r.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.ot_request.view') s)
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (@EmployeeId IS NULL OR r.[EmployeeId] = @EmployeeId)
      AND (@Mode IS NULL OR r.[Mode] = @Mode)
      AND (@Compensation IS NULL OR r.[Compensation] = @Compensation)
      AND (@Status IS NULL OR r.[Status] = @Status)
      AND (@FromDate IS NULL OR r.[WorkDate] >= @FromDate)
      AND (@ToDate IS NULL OR r.[WorkDate] <= @ToDate)
      AND (@Search IS NULL OR r.[EmployeeCode] LIKE @Search OR r.[EmployeeName] LIKE @Search OR r.[Reason] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [Id], [EmployeeId], [EmployeeCode], [EmployeeName], [Department], [LegalEntityId], [LegalEntityName],
           [WorkDate], [Mode], [StartAt], [EndAt], [BeforeNonOtHours], [CenterNonOtHours], [AfterNonOtHours], [RequestedMinutes],
           [Compensation], [IsLateRegistration], [Reason],
           [Status], [SubmittedAtUtc], [DecidedAtUtc], [DecidedByUserId], [DecidedByName],
           [DecisionNote], [ApproverUserId], [ApproverName], [CreatedAtUtc], [RowVersion]
    FROM #rows
    ORDER BY
        CASE WHEN @SortBy = N'WorkDate' AND @Dir = N'ASC' THEN [WorkDate] END ASC,
        CASE WHEN @SortBy = N'WorkDate' AND @Dir = N'DESC' THEN [WorkDate] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'RequestedMinutes' AND @Dir = N'ASC' THEN [RequestedMinutes] END ASC,
        CASE WHEN @SortBy = N'RequestedMinutes' AND @Dir = N'DESC' THEN [RequestedMinutes] END DESC,
        CASE WHEN @SortBy = N'Compensation' AND @Dir = N'ASC' THEN [Compensation] END ASC,
        CASE WHEN @SortBy = N'Compensation' AND @Dir = N'DESC' THEN [Compensation] END DESC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'DESC' THEN [Status] END DESC,
        CASE WHEN @SortBy = N'SubmittedAtUtc' AND @Dir = N'ASC' THEN [SubmittedAtUtc] END ASC,
        CASE WHEN @SortBy = N'SubmittedAtUtc' AND @Dir = N'DESC' THEN [SubmittedAtUtc] END DESC,
        [CreatedAtUtc] DESC, [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- PHẦN 3: chi tiết (2 result set: đơn kèm lũy kế tháng, lịch sử duyệt)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_OtRequest_GetById]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @Id UNIQUEIDENTIFIER = NULL,
    -- 1 = đường HR (cần quyền xem tại pháp nhân của đơn); 0 = tự phục vụ (chủ đơn, người duyệt được giao, người có quyền duyệt thay).
    @AsHr BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @LegalEntityId UNIQUEIDENTIFIER, @EmployeeUserId UNIQUEIDENTIFIER, @AssignedUserId UNIQUEIDENTIFIER,
            @RequestStatus NVARCHAR(20), @WorkflowStatus NVARCHAR(30), @InstanceId UNIQUEIDENTIFIER,
            @EmployeeId UNIQUEIDENTIFIER, @WorkDate DATE;
    DECLARE @CanView BIT = 0, @CanCreate BIT = 0, @CanApprove BIT = 0, @Visible BIT = 0;

    SELECT @LegalEntityId = r.[LegalEntityId], @EmployeeUserId = r.[EmployeeUserId], @AssignedUserId = r.[WorkflowAssignedUserId],
           @RequestStatus = r.[Status], @WorkflowStatus = r.[WorkflowStatus], @InstanceId = r.[WorkflowInstanceId],
           @EmployeeId = r.[EmployeeId], @WorkDate = r.[WorkDate]
    FROM [dbo].[fn_Ta_OtRequest_List]() r
    WHERE r.[Id] = @Id
      AND @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1);

    IF @LegalEntityId IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.ot_request.view') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanView = 1;
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.ot_request.create') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanCreate = 1;
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.ot_request.approve') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanApprove = 1;

        SET @Visible = CASE
            WHEN @AsHr = 1 THEN @CanView
            WHEN @EmployeeUserId = @CurrentUserId OR @AssignedUserId = @CurrentUserId OR @CanApprove = 1 THEN 1
            ELSE 0 END;
    END;

    -- Lũy kế tháng (Q-OT-3): các đơn OT KHÁC của cùng nhân viên, ngày làm thêm từ ngày 1 của tháng tới ngày của đơn này.
    DECLARE @MonthFrom DATE = CASE WHEN @WorkDate IS NULL THEN NULL ELSE DATEFROMPARTS(YEAR(@WorkDate), MONTH(@WorkDate), 1) END;
    DECLARE @MonthApproved INT = 0, @MonthPending INT = 0;
    IF @Visible = 1
        SELECT @MonthApproved = ISNULL(SUM(CASE WHEN o.[Status] = N'Approved' THEN o.[RequestedMinutes] END), 0),
               @MonthPending = ISNULL(SUM(CASE WHEN o.[Status] = N'Submitted' THEN o.[RequestedMinutes] END), 0)
        FROM [dbo].[fn_Ta_OtRequest_List]() o
        WHERE o.[EmployeeId] = @EmployeeId AND o.[Id] <> @Id
          AND o.[WorkDate] >= @MonthFrom AND o.[WorkDate] <= @WorkDate
          AND o.[Status] IN (N'Approved', N'Submitted');

    SELECT r.[Id], r.[EmployeeId], r.[EmployeeCode], r.[EmployeeName], r.[Department], r.[LegalEntityId], r.[LegalEntityName],
           r.[WorkDate], r.[Mode], r.[StartAt], r.[EndAt], r.[BeforeNonOtHours], r.[CenterNonOtHours], r.[AfterNonOtHours], r.[RequestedMinutes],
           r.[Compensation], r.[IsLateRegistration], r.[Reason],
           r.[Status], r.[SubmittedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], r.[DecidedByName],
           r.[DecisionNote], r.[ApproverUserId], r.[ApproverName], r.[CreatedByUserId], r.[CreatedByName], r.[CreatedAtUtc], r.[RowVersion],
           CAST(CASE WHEN @EmployeeUserId = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [IsMine],
           CAST(CASE WHEN @RequestStatus = N'Submitted' AND @WorkflowStatus = N'Pending'
                          AND (@EmployeeUserId IS NULL OR @EmployeeUserId <> @CurrentUserId)
                          AND (@AssignedUserId = @CurrentUserId OR @CanApprove = 1) THEN 1 ELSE 0 END AS BIT) AS [CanDecide],
           @CanApprove AS [CanHrCancel],
           @CanCreate AS [CanHrSubmit],
           @MonthFrom AS [MonthFromDate], @MonthApproved AS [MonthApprovedMinutes], @MonthPending AS [MonthPendingMinutes]
    FROM [dbo].[fn_Ta_OtRequest_List]() r
    WHERE r.[Id] = @Id AND @Visible = 1;

    SELECT h.[Action], h.[FromState], h.[ToState], h.[ActorUserId], u.[FullName] AS [ActorName], h.[Comments], h.[OccurredAtUtc]
    FROM [dbo].[Wf_History] h
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = h.[ActorUserId]
    WHERE h.[InstanceId] = @InstanceId AND @Visible = 1
    ORDER BY h.[OccurredAtUtc], h.[Id];
END;
GO

-- =========================================================================
-- PHẦN 4: lựa chọn khi lập đơn OT (luôn trả đúng 1 dòng)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_OtRequest_Options_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    -- NULL = lập đơn cho chính mình; có giá trị = HR lập thay (cần quyền ta.ot_request.create tại pháp nhân của nhân viên).
    @EmployeeId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @OwnerLegalEntityId UNIQUEIDENTIFIER;

    IF @CurrentUserId IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
    BEGIN
        IF @EmployeeId IS NULL
            SELECT TOP (1) @OwnerLegalEntityId = e.[LegalEntityId]
            FROM [dbo].[Hrm_Employees] e
            WHERE e.[UserId] = @CurrentUserId AND e.[IsDeleted] = 0;
        ELSE
            SELECT @OwnerLegalEntityId = e.[LegalEntityId]
            FROM [dbo].[Hrm_Employees] e
            WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0
              AND e.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.ot_request.create') s);
    END;

    -- Pháp nhân chưa có bản ghi cài đặt = mặc định của bảng: không nghỉ bù, không đăng ký bổ sung.
    SELECT CAST(CASE WHEN @OwnerLegalEntityId IS NULL THEN 0 ELSE 1 END AS BIT) AS [Available],
           CAST(CASE WHEN @OwnerLegalEntityId IS NOT NULL AND s.[CompOffEnabled] = 1 THEN 1 ELSE 0 END AS BIT) AS [CompOffEnabled],
           CASE WHEN @OwnerLegalEntityId IS NULL THEN 0 ELSE ISNULL(s.[OtLateRegistrationDays], 0) END AS [LateRegistrationDays]
    FROM (SELECT 1 AS [One]) x
    LEFT JOIN [dbo].[Ta_LegalEntitySettings] s ON s.[LegalEntityId] = @OwnerLegalEntityId;
END;
GO

-- =========================================================================
-- PHẦN 5: Q-PERM-2 — nhóm HR của đơn OT được xem danh sách nhân sự (ô chọn nhân viên)
-- =========================================================================
DECLARE @EmployeeViewId UNIQUEIDENTIFIER = (SELECT TOP (1) [Id] FROM [dbo].[Identity_Permissions] WHERE [Code] = 'hrm.employee.view');

IF @EmployeeViewId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT DISTINCT gp.[UserGroupId], @EmployeeViewId, SYSUTCDATETIME()
    FROM [dbo].[Identity_UserGroupPermissions] gp
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
    WHERE p.[Code] IN ('ta.ot_request.view', 'ta.ot_request.create', 'ta.ot_request.approve')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] x
                      WHERE x.[UserGroupId] = gp.[UserGroupId] AND x.[PermissionId] = @EmployeeViewId);
END;
GO

PRINT '--- Migration 20261205_0141 completed ---';
GO
