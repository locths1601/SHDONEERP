-- =========================================================================
-- MIGRATION: 20261205_0154_TaRequestInboxMineWithExplanation.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T28 — đơn giải trình công; phần dùng chung mọi loại đơn)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4, §6, §8 ("Chờ tôi duyệt", "Của tôi")
-- Mô tả:
--   1. sp_Ta_Request_Inbox_GetList (thay bản của 0142) — thêm nhánh ĐƠN GIẢI TRÌNH; @RequestType nhận thêm 'Explanation'.
--      Cùng bộ cột; với đơn giải trình: Title = phía bị thiếu (In / Out / Both), FromDate = ToDate = ngày giải trình,
--      TotalMinutes = NULL, TotalDays = NULL, Reason = lý do.
--   2. sp_Ta_Request_GetMine (thay bản của 0142) — thêm đơn giải trình vào "đơn của tôi": Title = Unit = phía bị thiếu,
--      StartAt / EndAt = giờ vào / ra đề xuất, TotalMinutes = 0, Place / TotalDays / DayCount = NULL.
--   Nhánh đơn nghỉ, công tác và làm thêm giờ giữ nguyên như 0142.
-- Phụ thuộc: 0113 (fn_Ta_LeaveRequest_List), 0125 (fn_Ta_MissionRequest_List), 0141 (fn_Ta_OtRequest_List),
--            0153 (fn_Ta_Explanation_List), 0080 (fn_Hrm_AllowedLegalEntities).
-- Phạm vi: @CurrentUserId NULL / tài khoản Inactive → không trả dữ liệu (fail-closed).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0154: TA request inbox + mine with explanations ---';
GO

-- =========================================================================
-- PHẦN 1: hộp "Chờ tôi duyệt" — đơn nghỉ + công tác + làm thêm giờ + giải trình
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Request_Inbox_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    -- NULL = mọi loại đơn; Leave | Mission | Ot | Explanation = chỉ loại đó.
    @RequestType NVARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @Active BIT = CASE WHEN @CurrentUserId IS NOT NULL
                                    AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
                               THEN 1 ELSE 0 END;

    SELECT x.[RequestType], x.[RequestId], x.[EmployeeId], x.[EmployeeCode], x.[EmployeeName], x.[Department],
           x.[LegalEntityId], x.[LegalEntityName], x.[Title], x.[FromDate], x.[ToDate],
           x.[TotalDays], x.[TotalMinutes], x.[Reason], x.[SubmittedAtUtc], x.[AssignedToMe], x.[RowVersion]
    FROM (
        -- Đơn nghỉ
        SELECT N'Leave' AS [RequestType], r.[Id] AS [RequestId], r.[EmployeeId], r.[EmployeeCode], r.[EmployeeName], r.[Department],
               r.[LegalEntityId], r.[LegalEntityName], r.[LeaveTypeName] AS [Title], r.[FromDate], r.[ToDate],
               r.[TotalDays], r.[TotalMinutes], r.[Reason], r.[SubmittedAtUtc],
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
               CAST(NULL AS DECIMAL(6,3)), m.[TotalMinutes], m.[Purpose], m.[SubmittedAtUtc],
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
               CAST(NULL AS DECIMAL(6,3)), o.[RequestedMinutes], o.[Reason], o.[SubmittedAtUtc],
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
               CAST(NULL AS DECIMAL(6,3)), CAST(NULL AS INT), g.[Reason], g.[SubmittedAtUtc],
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
    ) x
    WHERE @Active = 1
    ORDER BY x.[SubmittedAtUtc], x.[RequestId];
END;
GO

-- =========================================================================
-- PHẦN 2: "đơn của tôi" — mọi loại đơn của chính người đăng nhập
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
               r.[TotalMinutes], r.[TotalDays], CAST(NULL AS INT) AS [DayCount], r.[Reason], r.[Status], r.[SubmittedAtUtc],
               r.[DecidedByUserId], r.[DecidedByName], r.[ApproverUserId], r.[ApproverName], r.[CreatedAtUtc], r.[RowVersion]
        FROM [dbo].[fn_Ta_LeaveRequest_List]() r
        WHERE (@RequestType IS NULL OR @RequestType = N'Leave')
          AND r.[EmployeeUserId] = @CurrentUserId

        UNION ALL

        SELECT N'Mission', m.[Id], m.[MissionKind], m.[Location],
               m.[FromDate], m.[ToDate], m.[Unit], CAST(NULL AS NVARCHAR(2)),
               m.[StartAt], m.[EndAt],
               m.[TotalMinutes], CAST(NULL AS DECIMAL(6,3)), m.[DayCount], m.[Purpose], m.[Status], m.[SubmittedAtUtc],
               m.[DecidedByUserId], m.[DecidedByName], m.[ApproverUserId], m.[ApproverName], m.[CreatedAtUtc], m.[RowVersion]
        FROM [dbo].[fn_Ta_MissionRequest_List]() m
        WHERE (@RequestType IS NULL OR @RequestType = N'Mission')
          AND m.[EmployeeUserId] = @CurrentUserId

        UNION ALL

        SELECT N'Ot', o.[Id], o.[Compensation], CAST(NULL AS NVARCHAR(300)),
               o.[WorkDate], o.[WorkDate], o.[Mode], CAST(NULL AS NVARCHAR(2)),
               o.[StartAt], o.[EndAt],
               o.[RequestedMinutes], CAST(NULL AS DECIMAL(6,3)), CAST(NULL AS INT), o.[Reason], o.[Status], o.[SubmittedAtUtc],
               o.[DecidedByUserId], o.[DecidedByName], o.[ApproverUserId], o.[ApproverName], o.[CreatedAtUtc], o.[RowVersion]
        FROM [dbo].[fn_Ta_OtRequest_List]() o
        WHERE (@RequestType IS NULL OR @RequestType = N'Ot')
          AND o.[EmployeeUserId] = @CurrentUserId

        UNION ALL

        SELECT N'Explanation', g.[Id], g.[MissingType], CAST(NULL AS NVARCHAR(300)),
               g.[WorkDate], g.[WorkDate], g.[MissingType], CAST(NULL AS NVARCHAR(2)),
               g.[ProposedIn], g.[ProposedOut],
               0, CAST(NULL AS DECIMAL(6,3)), CAST(NULL AS INT), g.[Reason], g.[Status], g.[SubmittedAtUtc],
               g.[DecidedByUserId], g.[DecidedByName], g.[ApproverUserId], g.[ApproverName], g.[CreatedAtUtc], g.[RowVersion]
        FROM [dbo].[fn_Ta_Explanation_List]() g
        WHERE (@RequestType IS NULL OR @RequestType = N'Explanation')
          AND g.[EmployeeUserId] = @CurrentUserId
    ) x
    WHERE @Active = 1
      AND (@Status IS NULL OR x.[Status] = @Status);

    SELECT @TotalCount = COUNT(1) FROM #mine;

    SELECT [RequestType], [Id], [Title], [Place], [FromDate], [ToDate], [Unit], [HalfDaySession], [StartAt], [EndAt],
           [TotalMinutes], [TotalDays], [DayCount], [Reason], [Status], [SubmittedAtUtc],
           [DecidedByUserId], [DecidedByName], [ApproverUserId], [ApproverName], [CreatedAtUtc], [RowVersion]
    FROM #mine
    ORDER BY [FromDate] DESC, [CreatedAtUtc] DESC, [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

PRINT '--- Migration 20261205_0154 completed ---';
GO
