-- =========================================================================
-- MIGRATION: 20261205_0167_TaLateEarlyRequestReadProcedures.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T27 — đơn vào trễ / ra sớm)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §2.1 (D4), §3.4 (Ta_LateEarlyRequests), §6, §7, §8 ("Chờ tôi duyệt", "Của tôi")
-- Mô tả:
--   1. fn_Ta_LateEarlyRequest_List — một dòng / đơn vào trễ / ra sớm kèm tên nhân viên, người duyệt, người quyết định.
--   2. sp_Ta_LateEarlyRequest_GetPaged — danh sách cho HR, chỉ pháp nhân có quyền ta.late_early_request.view.
--   3. sp_Ta_LateEarlyRequest_GetById — chi tiết + lịch sử duyệt (2 result set), có kiểm quyền xem.
--   4. Q-PERM-2 (mặc định đã áp, TBD — như đơn nghỉ 0112, công tác 0125, OT 0141, giải trình 0153): nhóm quyền đang có quyền
--      HR của đơn vào trễ / ra sớm được cấp thêm hrm.employee.view để mở được ô chọn nhân viên. Chỉ cấp cho nhóm có quyền lúc chạy.
--   5. sp_Ta_Request_Inbox_GetList (thay bản của 0154) — thêm nhánh ĐƠN VÀO TRỄ / RA SỚM; @RequestType nhận thêm 'LateEarly'.
--      Thêm hai cột LateInMinutes / EarlyOutMinutes (NULL ở các loại đơn khác). Với đơn vào trễ / ra sớm: Title = loại lý do
--      (ChildCare / Personal / Other), FromDate / ToDate = khoảng ngày, TotalMinutes = NULL, TotalDays = NULL, Reason = lý do.
--   6. sp_Ta_Request_GetMine (thay bản của 0154) — thêm đơn vào trễ / ra sớm vào "đơn của tôi" và hai cột LateInMinutes /
--      EarlyOutMinutes: Title = loại lý do, Unit / StartAt / EndAt = NULL, TotalMinutes = 0, DayCount = số ngày của đơn.
--   Nhánh đơn nghỉ, công tác, làm thêm giờ và giải trình giữ nguyên như 0154.
--   Bảng Ta_LateEarlyRequests và CHECK (phút 0–480, tổng > 0, khoảng ngày, loại lý do) đã có từ 0098; quyền
--   ta.late_early_request.* từ 0099; quy trình TA_LATE_EARLY_REQUEST_APPROVAL từ 0112. Engine đọc đơn đã duyệt: 0168.
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0098, 0010 (Wf_*), 0099, 0113 (fn_Ta_LeaveRequest_List),
--            0125 (fn_Ta_MissionRequest_List), 0141 (fn_Ta_OtRequest_List), 0153 (fn_Ta_Explanation_List).
-- Phạm vi: @CurrentUserId NULL / tài khoản Inactive → không trả dữ liệu (fail-closed).
-- Safety: Idempotent (CREATE OR ALTER, NOT EXISTS), không NOLOCK, không dynamic SQL; sắp xếp theo whitelist.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0167: TA late/early request read procedures + inbox / mine ---';
GO

-- =========================================================================
-- PHẦN 1: nguồn dòng dùng chung
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_LateEarlyRequest_List] ()
RETURNS TABLE
AS
RETURN
    SELECT r.[Id], r.[EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[Department], e.[UserId] AS [EmployeeUserId],
           r.[LegalEntityId], le.[Name] AS [LegalEntityName],
           r.[FromDate], r.[ToDate], DATEDIFF(DAY, r.[FromDate], r.[ToDate]) + 1 AS [DayCount],
           r.[LateInMinutes], r.[EarlyOutMinutes], r.[ReasonType], r.[Reason],
           r.[Status], r.[SubmittedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], du.[FullName] AS [DecidedByName], r.[DecisionNote],
           r.[WorkflowInstanceId], wi.[Status] AS [WorkflowStatus], wi.[AssignedUserId] AS [WorkflowAssignedUserId],
           -- Người duyệt đang được giao: chỉ có nghĩa khi đơn còn chờ duyệt.
           CASE WHEN r.[Status] = N'Submitted' THEN wi.[AssignedUserId] END AS [ApproverUserId],
           CASE WHEN r.[Status] = N'Submitted' THEN au.[FullName] END AS [ApproverName],
           r.[CreatedByUserId], cu.[FullName] AS [CreatedByName],
           r.[CreatedAtUtc], r.[RowVersion]
    FROM [dbo].[Ta_LateEarlyRequests] r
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
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LateEarlyRequest_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @ReasonType NVARCHAR(20) = NULL,
    @Status NVARCHAR(20) = NULL,
    -- Đơn có khoảng ngày GIAO với [@FromDate, @ToDate].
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
    FROM [dbo].[fn_Ta_LateEarlyRequest_List]() r
    WHERE r.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.late_early_request.view') s)
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (@EmployeeId IS NULL OR r.[EmployeeId] = @EmployeeId)
      AND (@ReasonType IS NULL OR r.[ReasonType] = @ReasonType)
      AND (@Status IS NULL OR r.[Status] = @Status)
      AND (@FromDate IS NULL OR r.[ToDate] >= @FromDate)
      AND (@ToDate IS NULL OR r.[FromDate] <= @ToDate)
      AND (@Search IS NULL OR r.[EmployeeCode] LIKE @Search OR r.[EmployeeName] LIKE @Search OR r.[Reason] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [Id], [EmployeeId], [EmployeeCode], [EmployeeName], [Department], [LegalEntityId], [LegalEntityName],
           [FromDate], [ToDate], [DayCount], [LateInMinutes], [EarlyOutMinutes], [ReasonType], [Reason],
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
        CASE WHEN @SortBy = N'LateInMinutes' AND @Dir = N'ASC' THEN [LateInMinutes] END ASC,
        CASE WHEN @SortBy = N'LateInMinutes' AND @Dir = N'DESC' THEN [LateInMinutes] END DESC,
        CASE WHEN @SortBy = N'EarlyOutMinutes' AND @Dir = N'ASC' THEN [EarlyOutMinutes] END ASC,
        CASE WHEN @SortBy = N'EarlyOutMinutes' AND @Dir = N'DESC' THEN [EarlyOutMinutes] END DESC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'DESC' THEN [Status] END DESC,
        CASE WHEN @SortBy = N'SubmittedAtUtc' AND @Dir = N'ASC' THEN [SubmittedAtUtc] END ASC,
        CASE WHEN @SortBy = N'SubmittedAtUtc' AND @Dir = N'DESC' THEN [SubmittedAtUtc] END DESC,
        [CreatedAtUtc] DESC, [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- PHẦN 3: chi tiết (2 result set: đơn, lịch sử duyệt)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LateEarlyRequest_GetById]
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
    FROM [dbo].[fn_Ta_LateEarlyRequest_List]() r
    WHERE r.[Id] = @Id
      AND @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1);

    IF @LegalEntityId IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.late_early_request.view') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanView = 1;
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.late_early_request.create') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanCreate = 1;
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.late_early_request.approve') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanApprove = 1;

        SET @Visible = CASE
            WHEN @AsHr = 1 THEN @CanView
            WHEN @EmployeeUserId = @CurrentUserId OR @AssignedUserId = @CurrentUserId OR @CanApprove = 1 THEN 1
            ELSE 0 END;
    END;

    SELECT r.[Id], r.[EmployeeId], r.[EmployeeCode], r.[EmployeeName], r.[Department], r.[LegalEntityId], r.[LegalEntityName],
           r.[FromDate], r.[ToDate], r.[DayCount], r.[LateInMinutes], r.[EarlyOutMinutes], r.[ReasonType], r.[Reason],
           r.[Status], r.[SubmittedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], r.[DecidedByName],
           r.[DecisionNote], r.[ApproverUserId], r.[ApproverName], r.[CreatedByUserId], r.[CreatedByName], r.[CreatedAtUtc], r.[RowVersion],
           CAST(CASE WHEN @EmployeeUserId = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [IsMine],
           CAST(CASE WHEN @RequestStatus = N'Submitted' AND @WorkflowStatus = N'Pending'
                          AND (@EmployeeUserId IS NULL OR @EmployeeUserId <> @CurrentUserId)
                          AND (@AssignedUserId = @CurrentUserId OR @CanApprove = 1) THEN 1 ELSE 0 END AS BIT) AS [CanDecide],
           @CanApprove AS [CanHrCancel],
           @CanCreate AS [CanHrSubmit]
    FROM [dbo].[fn_Ta_LateEarlyRequest_List]() r
    WHERE r.[Id] = @Id AND @Visible = 1;

    SELECT h.[Action], h.[FromState], h.[ToState], h.[ActorUserId], u.[FullName] AS [ActorName], h.[Comments], h.[OccurredAtUtc]
    FROM [dbo].[Wf_History] h
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = h.[ActorUserId]
    WHERE h.[InstanceId] = @InstanceId AND @Visible = 1
    ORDER BY h.[OccurredAtUtc], h.[Id];
END;
GO

-- =========================================================================
-- PHẦN 4: Q-PERM-2 — nhóm HR của đơn vào trễ / ra sớm được xem danh sách nhân sự (ô chọn nhân viên)
-- =========================================================================
DECLARE @EmployeeViewId UNIQUEIDENTIFIER = (SELECT TOP (1) [Id] FROM [dbo].[Identity_Permissions] WHERE [Code] = 'hrm.employee.view');

IF @EmployeeViewId IS NOT NULL
BEGIN
    INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
    SELECT DISTINCT gp.[UserGroupId], @EmployeeViewId, SYSUTCDATETIME()
    FROM [dbo].[Identity_UserGroupPermissions] gp
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
    WHERE p.[Code] IN ('ta.late_early_request.view', 'ta.late_early_request.create', 'ta.late_early_request.approve')
      AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] x
                      WHERE x.[UserGroupId] = gp.[UserGroupId] AND x.[PermissionId] = @EmployeeViewId);
END;
GO

-- =========================================================================
-- PHẦN 5: hộp "Chờ tôi duyệt" — đơn nghỉ + công tác + làm thêm giờ + giải trình + vào trễ / ra sớm
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Request_Inbox_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    -- NULL = mọi loại đơn; Leave | Mission | Ot | Explanation | LateEarly = chỉ loại đó.
    @RequestType NVARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Active BIT = CASE WHEN @CurrentUserId IS NOT NULL
                                    AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
                               THEN 1 ELSE 0 END;

    SELECT x.[RequestType], x.[RequestId], x.[EmployeeId], x.[EmployeeCode], x.[EmployeeName], x.[Department],
           x.[LegalEntityId], x.[LegalEntityName], x.[Title], x.[FromDate], x.[ToDate],
           x.[TotalDays], x.[TotalMinutes], x.[LateInMinutes], x.[EarlyOutMinutes], x.[Reason], x.[SubmittedAtUtc], x.[AssignedToMe], x.[RowVersion]
    FROM (
        -- Đơn nghỉ
        SELECT N'Leave' AS [RequestType], r.[Id] AS [RequestId], r.[EmployeeId], r.[EmployeeCode], r.[EmployeeName], r.[Department],
               r.[LegalEntityId], r.[LegalEntityName], r.[LeaveTypeName] AS [Title], r.[FromDate], r.[ToDate],
               r.[TotalDays], r.[TotalMinutes], CAST(NULL AS INT) AS [LateInMinutes], CAST(NULL AS INT) AS [EarlyOutMinutes], r.[Reason], r.[SubmittedAtUtc],
               CAST(CASE WHEN r.[WorkflowAssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [AssignedToMe],
               r.[RowVersion]
        FROM [dbo].[fn_Ta_LeaveRequest_List]() r
        WHERE (@RequestType IS NULL OR @RequestType = N'Leave')
          AND r.[Status] = N'Submitted'
          AND r.[WorkflowStatus] = N'Pending'
          -- Chủ đơn không tự duyệt nên đơn của chính mình không vào hộp.
          AND (r.[EmployeeUserId] IS NULL OR r.[EmployeeUserId] <> @CurrentUserId)
          AND (r.[WorkflowAssignedUserId] = @CurrentUserId
               OR (r.[WorkflowAssignedUserId] IS NULL
                   AND r.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.approve') s)))

        UNION ALL

        -- Đơn công tác
        SELECT N'Mission', m.[Id], m.[EmployeeId], m.[EmployeeCode], m.[EmployeeName], m.[Department],
               m.[LegalEntityId], m.[LegalEntityName], m.[MissionKind], m.[FromDate], m.[ToDate],
               CAST(NULL AS DECIMAL(6,3)), m.[TotalMinutes], CAST(NULL AS INT), CAST(NULL AS INT), m.[Purpose], m.[SubmittedAtUtc],
               CAST(CASE WHEN m.[WorkflowAssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT),
               m.[RowVersion]
        FROM [dbo].[fn_Ta_MissionRequest_List]() m
        WHERE (@RequestType IS NULL OR @RequestType = N'Mission')
          AND m.[Status] = N'Submitted'
          AND m.[WorkflowStatus] = N'Pending'
          AND (m.[EmployeeUserId] IS NULL OR m.[EmployeeUserId] <> @CurrentUserId)
          AND (m.[WorkflowAssignedUserId] = @CurrentUserId
               OR (m.[WorkflowAssignedUserId] IS NULL
                   AND m.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.mission_request.approve') s)))

        UNION ALL

        -- Đơn làm thêm giờ
        SELECT N'Ot', o.[Id], o.[EmployeeId], o.[EmployeeCode], o.[EmployeeName], o.[Department],
               o.[LegalEntityId], o.[LegalEntityName], o.[Compensation], o.[WorkDate], o.[WorkDate],
               CAST(NULL AS DECIMAL(6,3)), o.[RequestedMinutes], CAST(NULL AS INT), CAST(NULL AS INT), o.[Reason], o.[SubmittedAtUtc],
               CAST(CASE WHEN o.[WorkflowAssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT),
               o.[RowVersion]
        FROM [dbo].[fn_Ta_OtRequest_List]() o
        WHERE (@RequestType IS NULL OR @RequestType = N'Ot')
          AND o.[Status] = N'Submitted'
          AND o.[WorkflowStatus] = N'Pending'
          AND (o.[EmployeeUserId] IS NULL OR o.[EmployeeUserId] <> @CurrentUserId)
          AND (o.[WorkflowAssignedUserId] = @CurrentUserId
               OR (o.[WorkflowAssignedUserId] IS NULL
                   AND o.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.ot_request.approve') s)))

        UNION ALL

        -- Đơn giải trình công
        SELECT N'Explanation', g.[Id], g.[EmployeeId], g.[EmployeeCode], g.[EmployeeName], g.[Department],
               g.[LegalEntityId], g.[LegalEntityName], g.[MissingType], g.[WorkDate], g.[WorkDate],
               CAST(NULL AS DECIMAL(6,3)), CAST(NULL AS INT), CAST(NULL AS INT), CAST(NULL AS INT), g.[Reason], g.[SubmittedAtUtc],
               CAST(CASE WHEN g.[WorkflowAssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT),
               g.[RowVersion]
        FROM [dbo].[fn_Ta_Explanation_List]() g
        WHERE (@RequestType IS NULL OR @RequestType = N'Explanation')
          AND g.[Status] = N'Submitted'
          AND g.[WorkflowStatus] = N'Pending'
          AND (g.[EmployeeUserId] IS NULL OR g.[EmployeeUserId] <> @CurrentUserId)
          AND (g.[WorkflowAssignedUserId] = @CurrentUserId
               OR (g.[WorkflowAssignedUserId] IS NULL
                   AND g.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.explanation.approve') s)))

        UNION ALL

        -- Đơn vào trễ / ra sớm
        SELECT N'LateEarly', q.[Id], q.[EmployeeId], q.[EmployeeCode], q.[EmployeeName], q.[Department],
               q.[LegalEntityId], q.[LegalEntityName], q.[ReasonType], q.[FromDate], q.[ToDate],
               CAST(NULL AS DECIMAL(6,3)), CAST(NULL AS INT), q.[LateInMinutes], q.[EarlyOutMinutes], q.[Reason], q.[SubmittedAtUtc],
               CAST(CASE WHEN q.[WorkflowAssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT),
               q.[RowVersion]
        FROM [dbo].[fn_Ta_LateEarlyRequest_List]() q
        WHERE (@RequestType IS NULL OR @RequestType = N'LateEarly')
          AND q.[Status] = N'Submitted'
          AND q.[WorkflowStatus] = N'Pending'
          AND (q.[EmployeeUserId] IS NULL OR q.[EmployeeUserId] <> @CurrentUserId)
          AND (q.[WorkflowAssignedUserId] = @CurrentUserId
               OR (q.[WorkflowAssignedUserId] IS NULL
                   AND q.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.late_early_request.approve') s)))
    ) x
    WHERE @Active = 1
    ORDER BY x.[SubmittedAtUtc], x.[RequestId];
END;
GO

-- =========================================================================
-- PHẦN 6: "đơn của tôi" — mọi loại đơn của chính người đăng nhập
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Request_GetMine]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @RequestType NVARCHAR(20) = NULL,
    @Status NVARCHAR(20) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 20,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 20;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Active BIT = CASE WHEN @CurrentUserId IS NOT NULL
                                    AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
                               THEN 1 ELSE 0 END;

    -- Nhân viên được suy ra từ tài khoản đăng nhập (EmployeeUserId = @CurrentUserId).
    SELECT x.* INTO #mine
    FROM (
        SELECT N'Leave' AS [RequestType], r.[Id], r.[LeaveTypeName] AS [Title], CAST(NULL AS NVARCHAR(300)) AS [Place],
               r.[FromDate], r.[ToDate], r.[Unit], r.[HalfDaySession],
               CAST(NULL AS DATETIME2(0)) AS [StartAt], CAST(NULL AS DATETIME2(0)) AS [EndAt],
               r.[TotalMinutes], r.[TotalDays], CAST(NULL AS INT) AS [DayCount],
               CAST(NULL AS INT) AS [LateInMinutes], CAST(NULL AS INT) AS [EarlyOutMinutes], r.[Reason], r.[Status], r.[SubmittedAtUtc],
               r.[DecidedByUserId], r.[DecidedByName], r.[ApproverUserId], r.[ApproverName], r.[CreatedAtUtc], r.[RowVersion]
        FROM [dbo].[fn_Ta_LeaveRequest_List]() r
        WHERE (@RequestType IS NULL OR @RequestType = N'Leave')
          AND r.[EmployeeUserId] = @CurrentUserId

        UNION ALL

        SELECT N'Mission', m.[Id], m.[MissionKind], m.[Location],
               m.[FromDate], m.[ToDate], m.[Unit], CAST(NULL AS NVARCHAR(2)),
               m.[StartAt], m.[EndAt],
               m.[TotalMinutes], CAST(NULL AS DECIMAL(6,3)), m.[DayCount], CAST(NULL AS INT), CAST(NULL AS INT), m.[Purpose], m.[Status], m.[SubmittedAtUtc],
               m.[DecidedByUserId], m.[DecidedByName], m.[ApproverUserId], m.[ApproverName], m.[CreatedAtUtc], m.[RowVersion]
        FROM [dbo].[fn_Ta_MissionRequest_List]() m
        WHERE (@RequestType IS NULL OR @RequestType = N'Mission')
          AND m.[EmployeeUserId] = @CurrentUserId

        UNION ALL

        SELECT N'Ot', o.[Id], o.[Compensation], CAST(NULL AS NVARCHAR(300)),
               o.[WorkDate], o.[WorkDate], o.[Mode], CAST(NULL AS NVARCHAR(2)),
               o.[StartAt], o.[EndAt],
               o.[RequestedMinutes], CAST(NULL AS DECIMAL(6,3)), CAST(NULL AS INT), CAST(NULL AS INT), CAST(NULL AS INT), o.[Reason], o.[Status], o.[SubmittedAtUtc],
               o.[DecidedByUserId], o.[DecidedByName], o.[ApproverUserId], o.[ApproverName], o.[CreatedAtUtc], o.[RowVersion]
        FROM [dbo].[fn_Ta_OtRequest_List]() o
        WHERE (@RequestType IS NULL OR @RequestType = N'Ot')
          AND o.[EmployeeUserId] = @CurrentUserId

        UNION ALL

        SELECT N'Explanation', g.[Id], g.[MissingType], CAST(NULL AS NVARCHAR(300)),
               g.[WorkDate], g.[WorkDate], g.[MissingType], CAST(NULL AS NVARCHAR(2)),
               g.[ProposedIn], g.[ProposedOut],
               0, CAST(NULL AS DECIMAL(6,3)), CAST(NULL AS INT), CAST(NULL AS INT), CAST(NULL AS INT), g.[Reason], g.[Status], g.[SubmittedAtUtc],
               g.[DecidedByUserId], g.[DecidedByName], g.[ApproverUserId], g.[ApproverName], g.[CreatedAtUtc], g.[RowVersion]
        FROM [dbo].[fn_Ta_Explanation_List]() g
        WHERE (@RequestType IS NULL OR @RequestType = N'Explanation')
          AND g.[EmployeeUserId] = @CurrentUserId

        UNION ALL

        SELECT N'LateEarly', q.[Id], q.[ReasonType], CAST(NULL AS NVARCHAR(300)),
               q.[FromDate], q.[ToDate], CAST(NULL AS NVARCHAR(20)), CAST(NULL AS NVARCHAR(2)),
               CAST(NULL AS DATETIME2(0)), CAST(NULL AS DATETIME2(0)),
               0, CAST(NULL AS DECIMAL(6,3)), q.[DayCount], q.[LateInMinutes], q.[EarlyOutMinutes], q.[Reason], q.[Status], q.[SubmittedAtUtc],
               q.[DecidedByUserId], q.[DecidedByName], q.[ApproverUserId], q.[ApproverName], q.[CreatedAtUtc], q.[RowVersion]
        FROM [dbo].[fn_Ta_LateEarlyRequest_List]() q
        WHERE (@RequestType IS NULL OR @RequestType = N'LateEarly')
          AND q.[EmployeeUserId] = @CurrentUserId
    ) x
    WHERE @Active = 1
      AND (@Status IS NULL OR x.[Status] = @Status);

    SELECT @TotalCount = COUNT(1) FROM #mine;

    SELECT [RequestType], [Id], [Title], [Place], [FromDate], [ToDate], [Unit], [HalfDaySession], [StartAt], [EndAt],
           [TotalMinutes], [TotalDays], [DayCount], [LateInMinutes], [EarlyOutMinutes], [Reason], [Status], [SubmittedAtUtc],
           [DecidedByUserId], [DecidedByName], [ApproverUserId], [ApproverName], [CreatedAtUtc], [RowVersion]
    FROM #mine
    ORDER BY [FromDate] DESC, [CreatedAtUtc] DESC, [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

PRINT '--- Migration 20261205_0167 completed ---';
GO
