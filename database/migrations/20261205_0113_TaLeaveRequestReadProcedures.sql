-- =========================================================================
-- MIGRATION: 20261205_0113_TaLeaveRequestReadProcedures.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T19 — nhân duyệt + đơn nghỉ)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4, §6, §7 (Đơn), §8 ("Chờ tôi duyệt")
-- Mô tả:
--   Dùng chung cho mọi loại đơn (nhân duyệt):
--     1. sp_Ta_Request_ScheduleDay_GetList — lịch đã resolve của 1 nhân viên kèm các khoảng KHÔNG phải OT của ca,
--        đầu vào để sinh khoảng của đơn lúc gửi duyệt (không phải endpoint: service ghi gọi sau khi đã kiểm quyền).
--     2. sp_Ta_Request_Inbox_GetList — hộp "Chờ tôi duyệt": đơn giao đích danh cho người dùng + đơn chưa có người duyệt
--        mà người dùng có quyền duyệt thay tại pháp nhân của đơn. Loại đơn mới: thêm một nhánh UNION ALL (migration mới).
--   Đơn nghỉ:
--     3. fn_Ta_LeaveRequest_List — một dòng / đơn kèm tên nhân viên, loại nghỉ, người duyệt, người quyết định.
--     4. sp_Ta_LeaveRequest_GetPaged — danh sách cho HR, chỉ pháp nhân có quyền ta.leave_request.view.
--     5. sp_Ta_LeaveRequest_GetMine — đơn của chính người đăng nhập.
--     6. sp_Ta_LeaveRequest_GetById — chi tiết + khoảng nghỉ + lịch sử duyệt (3 result set), có kiểm quyền xem.
--     7. sp_Ta_LeaveRequest_LeaveType_GetOptions — loại nghỉ chọn được khi lập đơn.
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0098 (Ta_LeaveRequests*), 0101 (fn_Ta_ResolveSchedule), 0010 (Wf_*).
-- Phạm vi: @CurrentUserId NULL / tài khoản Inactive → không trả dữ liệu (fail-closed).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL; sắp xếp theo whitelist.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0113: TA leave request read procedures ---';
GO

-- =========================================================================
-- PHẦN 1: NHÂN DUYỆT — lịch để sinh khoảng
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Request_ScheduleDay_GetList]
    @EmployeeId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;

    -- PeriodsJson: các khoảng của ca KHÔNG phải OT (làm việc + nghỉ giữa ca), theo thứ tự giờ; NULL khi ngày không có ca.
    SELECT r.[WorkDate], r.[DayType], r.[HasEmployment],
           (SELECT p.[StartOffsetMinutes] AS [startOffsetMinutes], p.[EndOffsetMinutes] AS [endOffsetMinutes], p.[IsWorking] AS [isWorking]
            FROM [dbo].[Ta_ShiftPeriods] p
            WHERE p.[ShiftId] = r.[ShiftId] AND p.[OtIndex] = 0
            ORDER BY p.[StartOffsetMinutes]
            FOR JSON PATH) AS [PeriodsJson]
    FROM [dbo].[fn_Ta_ResolveSchedule](@EmployeeId, @FromDate, @ToDate) r
    WHERE @EmployeeId IS NOT NULL AND @FromDate IS NOT NULL AND @ToDate IS NOT NULL
      AND @ToDate >= @FromDate AND DATEDIFF(DAY, @FromDate, @ToDate) <= 366
    ORDER BY r.[WorkDate];
END;
GO

-- =========================================================================
-- PHẦN 2: ĐƠN NGHỈ — nguồn dòng dùng chung
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_LeaveRequest_List] ()
RETURNS TABLE
AS
RETURN
    SELECT r.[Id], r.[EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[Department], e.[UserId] AS [EmployeeUserId],
           r.[LegalEntityId], le.[Name] AS [LegalEntityName],
           r.[LeaveTypeId], lt.[Code] AS [LeaveTypeCode], lt.[Name] AS [LeaveTypeName], lt.[PayType],
           r.[FromDate], r.[ToDate], iv.[Unit], iv.[HalfDaySession],
           r.[TotalMinutes], r.[TotalDays], r.[Reason], r.[Status],
           r.[SubmittedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], du.[FullName] AS [DecidedByName], r.[DecisionNote],
           r.[WorkflowInstanceId], wi.[Status] AS [WorkflowStatus], wi.[AssignedUserId] AS [WorkflowAssignedUserId],
           -- Người duyệt đang được giao: chỉ có nghĩa khi đơn còn chờ duyệt.
           CASE WHEN r.[Status] = N'Submitted' THEN wi.[AssignedUserId] END AS [ApproverUserId],
           CASE WHEN r.[Status] = N'Submitted' THEN au.[FullName] END AS [ApproverName],
           r.[AttachmentDocumentIdsJson], r.[CreatedByUserId], cu.[FullName] AS [CreatedByName],
           r.[CreatedAtUtc], r.[RowVersion]
    FROM [dbo].[Ta_LeaveRequests] r
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = r.[EmployeeId]
    JOIN [dbo].[Ta_LeaveTypes] lt ON lt.[Id] = r.[LeaveTypeId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    LEFT JOIN [dbo].[Wf_Instances] wi ON wi.[Id] = r.[WorkflowInstanceId]
    LEFT JOIN [dbo].[Identity_Users] au ON au.[Id] = wi.[AssignedUserId]
    LEFT JOIN [dbo].[Identity_Users] du ON du.[Id] = r.[DecidedByUserId]
    LEFT JOIN [dbo].[Identity_Users] cu ON cu.[Id] = r.[CreatedByUserId]
    OUTER APPLY (SELECT TOP (1) i.[Unit], i.[HalfDaySession]
                 FROM [dbo].[Ta_LeaveRequestIntervals] i
                 WHERE i.[LeaveRequestId] = r.[Id]
                 ORDER BY i.[StartAt]) iv;
GO

-- =========================================================================
-- PHẦN 3: NHÂN DUYỆT — hộp "Chờ tôi duyệt"
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Request_Inbox_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Đơn nghỉ. (Công tác, OT, trễ/sớm, giải trình: mỗi loại thêm một nhánh UNION ALL cùng bộ cột.)
    SELECT N'Leave' AS [RequestType], r.[Id] AS [RequestId], r.[EmployeeId], r.[EmployeeCode], r.[EmployeeName], r.[Department],
           r.[LegalEntityId], r.[LegalEntityName], r.[LeaveTypeName] AS [Title], r.[FromDate], r.[ToDate],
           r.[TotalDays], r.[TotalMinutes], r.[Reason], r.[SubmittedAtUtc],
           CAST(CASE WHEN r.[WorkflowAssignedUserId] = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [AssignedToMe],
           r.[RowVersion]
    FROM [dbo].[fn_Ta_LeaveRequest_List]() r
    WHERE @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
      AND r.[Status] = N'Submitted'
      AND r.[WorkflowStatus] = N'Pending'
      -- Chủ đơn không tự duyệt nên đơn của chính mình không vào hộp.
      AND (r.[EmployeeUserId] IS NULL OR r.[EmployeeUserId] <> @CurrentUserId)
      AND (r.[WorkflowAssignedUserId] = @CurrentUserId
           OR (r.[WorkflowAssignedUserId] IS NULL
               AND r.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.approve') s)))
    ORDER BY [SubmittedAtUtc], [RequestId];
END;
GO

-- =========================================================================
-- PHẦN 4: ĐƠN NGHỈ — danh sách cho HR
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LeaveRequest_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @LeaveTypeId UNIQUEIDENTIFIER = NULL,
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
    FROM [dbo].[fn_Ta_LeaveRequest_List]() r
    WHERE r.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.view') s)
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (@EmployeeId IS NULL OR r.[EmployeeId] = @EmployeeId)
      AND (@LeaveTypeId IS NULL OR r.[LeaveTypeId] = @LeaveTypeId)
      AND (@Status IS NULL OR r.[Status] = @Status)
      AND (@FromDate IS NULL OR r.[ToDate] >= @FromDate)
      AND (@ToDate IS NULL OR r.[FromDate] <= @ToDate)
      AND (@Search IS NULL OR r.[EmployeeCode] LIKE @Search OR r.[EmployeeName] LIKE @Search
           OR r.[LeaveTypeName] LIKE @Search OR r.[LeaveTypeCode] LIKE @Search OR r.[Reason] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [Id], [EmployeeId], [EmployeeCode], [EmployeeName], [Department], [LegalEntityId], [LegalEntityName],
           [LeaveTypeId], [LeaveTypeCode], [LeaveTypeName], [PayType], [FromDate], [ToDate], [Unit], [HalfDaySession],
           [TotalMinutes], [TotalDays], [Reason], [Status], [SubmittedAtUtc], [DecidedAtUtc], [DecidedByUserId], [DecidedByName],
           [DecisionNote], [ApproverUserId], [ApproverName], [CreatedAtUtc], [RowVersion]
    FROM #rows
    ORDER BY
        CASE WHEN @SortBy = N'FromDate' AND @Dir = N'ASC' THEN [FromDate] END ASC,
        CASE WHEN @SortBy = N'FromDate' AND @Dir = N'DESC' THEN [FromDate] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'LeaveTypeName' AND @Dir = N'ASC' THEN [LeaveTypeName] END ASC,
        CASE WHEN @SortBy = N'LeaveTypeName' AND @Dir = N'DESC' THEN [LeaveTypeName] END DESC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'ASC' THEN [Status] END ASC,
        CASE WHEN @SortBy = N'Status' AND @Dir = N'DESC' THEN [Status] END DESC,
        CASE WHEN @SortBy = N'TotalDays' AND @Dir = N'ASC' THEN [TotalDays] END ASC,
        CASE WHEN @SortBy = N'TotalDays' AND @Dir = N'DESC' THEN [TotalDays] END DESC,
        CASE WHEN @SortBy = N'SubmittedAtUtc' AND @Dir = N'ASC' THEN [SubmittedAtUtc] END ASC,
        CASE WHEN @SortBy = N'SubmittedAtUtc' AND @Dir = N'DESC' THEN [SubmittedAtUtc] END DESC,
        [CreatedAtUtc] DESC, [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- PHẦN 5: ĐƠN NGHỈ — đơn của tôi
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LeaveRequest_GetMine]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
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

    -- Nhân viên được suy ra từ tài khoản đăng nhập; SP không nhận mã nhân viên.
    SELECT r.* INTO #mine
    FROM [dbo].[fn_Ta_LeaveRequest_List]() r
    WHERE @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
      AND r.[EmployeeUserId] = @CurrentUserId
      AND (@Status IS NULL OR r.[Status] = @Status);

    SELECT @TotalCount = COUNT(1) FROM #mine;

    SELECT [Id], [EmployeeId], [EmployeeCode], [EmployeeName], [Department], [LegalEntityId], [LegalEntityName],
           [LeaveTypeId], [LeaveTypeCode], [LeaveTypeName], [PayType], [FromDate], [ToDate], [Unit], [HalfDaySession],
           [TotalMinutes], [TotalDays], [Reason], [Status], [SubmittedAtUtc], [DecidedAtUtc], [DecidedByUserId], [DecidedByName],
           [DecisionNote], [ApproverUserId], [ApproverName], [CreatedAtUtc], [RowVersion]
    FROM #mine
    ORDER BY [FromDate] DESC, [CreatedAtUtc] DESC, [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- PHẦN 6: ĐƠN NGHỈ — chi tiết (3 result set: đơn, khoảng nghỉ, lịch sử duyệt)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LeaveRequest_GetById]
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
    FROM [dbo].[fn_Ta_LeaveRequest_List]() r
    WHERE r.[Id] = @Id
      AND @CurrentUserId IS NOT NULL
      AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1);

    IF @LegalEntityId IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.view') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanView = 1;
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.create') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanCreate = 1;
        IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.approve') s WHERE s.[LegalEntityId] = @LegalEntityId) SET @CanApprove = 1;

        SET @Visible = CASE
            WHEN @AsHr = 1 THEN @CanView
            WHEN @EmployeeUserId = @CurrentUserId OR @AssignedUserId = @CurrentUserId OR @CanApprove = 1 THEN 1
            ELSE 0 END;
    END;

    SELECT r.[Id], r.[EmployeeId], r.[EmployeeCode], r.[EmployeeName], r.[Department], r.[LegalEntityId], r.[LegalEntityName],
           r.[LeaveTypeId], r.[LeaveTypeCode], r.[LeaveTypeName], r.[PayType], r.[FromDate], r.[ToDate], r.[Unit], r.[HalfDaySession],
           r.[TotalMinutes], r.[TotalDays], r.[Reason], r.[Status], r.[SubmittedAtUtc], r.[DecidedAtUtc], r.[DecidedByUserId], r.[DecidedByName],
           r.[DecisionNote], r.[ApproverUserId], r.[ApproverName], r.[CreatedByUserId], r.[CreatedByName], r.[CreatedAtUtc], r.[RowVersion],
           CASE WHEN r.[AttachmentDocumentIdsJson] IS NULL THEN 0 ELSE (SELECT COUNT(1) FROM OPENJSON(r.[AttachmentDocumentIdsJson])) END AS [AttachmentCount],
           CAST(CASE WHEN @EmployeeUserId = @CurrentUserId THEN 1 ELSE 0 END AS BIT) AS [IsMine],
           CAST(CASE WHEN @RequestStatus = N'Submitted' AND @WorkflowStatus = N'Pending'
                          AND (@EmployeeUserId IS NULL OR @EmployeeUserId <> @CurrentUserId)
                          AND (@AssignedUserId = @CurrentUserId OR @CanApprove = 1) THEN 1 ELSE 0 END AS BIT) AS [CanDecide],
           @CanApprove AS [CanHrCancel],
           @CanCreate AS [CanHrSubmit]
    FROM [dbo].[fn_Ta_LeaveRequest_List]() r
    WHERE r.[Id] = @Id AND @Visible = 1;

    SELECT i.[WorkDate], i.[Unit], i.[HalfDaySession], i.[StartAt], i.[EndAt], i.[Minutes]
    FROM [dbo].[Ta_LeaveRequestIntervals] i
    WHERE i.[LeaveRequestId] = @Id AND @Visible = 1
    ORDER BY i.[StartAt];

    SELECT h.[Action], h.[FromState], h.[ToState], h.[ActorUserId], u.[FullName] AS [ActorName], h.[Comments], h.[OccurredAtUtc]
    FROM [dbo].[Wf_History] h
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = h.[ActorUserId]
    WHERE h.[InstanceId] = @InstanceId AND @Visible = 1
    ORDER BY h.[OccurredAtUtc], h.[Id];
END;
GO

-- =========================================================================
-- PHẦN 7: ĐƠN NGHỈ — loại nghỉ chọn được khi lập đơn
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_LeaveRequest_LeaveType_GetOptions]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    -- NULL = lập đơn cho chính mình; có giá trị = HR lập thay (cần quyền ta.leave_request.create tại pháp nhân của nhân viên).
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
              AND e.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.create') s);
    END;

    SELECT t.[Id], t.[Code], t.[Name], t.[PayType], t.[AllowDay], t.[AllowHalfDay], t.[AllowHour], t.[RequiresAttachment],
           t.[MaxDaysPerRequest], t.[OrderIndex]
    FROM [dbo].[Ta_LeaveTypes] t
    WHERE @OwnerLegalEntityId IS NOT NULL
      AND t.[IsActive] = 1
      AND (t.[LegalEntityId] IS NULL OR t.[LegalEntityId] = @OwnerLegalEntityId)
    ORDER BY t.[OrderIndex], t.[Code];
END;
GO

PRINT '--- Migration 20261205_0113 completed ---';
GO
