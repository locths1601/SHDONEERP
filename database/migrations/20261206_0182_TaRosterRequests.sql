-- =========================================================================
-- MIGRATION: 20261206_0182_TaRosterRequests.sql
-- Module: TA — Chấm công & Nghỉ phép (roster tổng hợp, Task 2: đơn của các nhân viên trên trang)
-- Thiết kế: docs/superpowers/specs/2026-12-06-ta-roster-overlay-design.md §6.1 (mục 2), §6.3; kế hoạch R4, R5, R6.
-- Mô tả:
--   sp_Ta_Schedule_RosterRequests_GetList  một dòng / (đơn, ngày công) trong @FromDate..@ToDate của các đơn nghỉ / công tác /
--       OT / trễ-sớm ở trạng thái Submitted | Approved (không Draft / Rejected / Cancelled, không giải trình chấm công, không
--       bao giờ trả Reason) của các nhân viên trong @EmployeeIds mà người gọi thấy được bằng ta.schedule.view.
--       Nghỉ: phút tính lại theo ca hiện tại (fn_Ta_RosterLeaveDayMinutes, 0181); LeaveTypeName / PayType = NULL khi người gọi
--             không có ta.leave_request.view ở pháp nhân của NHÂN VIÊN (§6.3).
--       Công tác: các khoảng của đơn trong ngày — cộng phút, bắt đầu sớm nhất, kết thúc muộn nhất; mọi MissionKind.
--       OT: ngày công của đơn, Minutes = RequestedMinutes của fn_Ta_OtRequest_List; ByHour không có giờ.
--       Trễ / sớm (R6): mọi ngày của đơn trong khoảng có RequiredMinutes > 0 (kể cả ngày lễ), Minutes = trễ + sớm, không giờ.
--       Cờ thao tác (R4: theo pháp nhân của ĐƠN):
--         CanDecide   = khớp TaApprovalKernel.DecideAsync: đơn Submitted, instance Pending, người gọi không phải chủ đơn,
--                       là người được giao HOẶC có ta.<loại>.approve, chưa quyết định cấp nào của instance, và (đơn một cấp
--                       HOẶC còn một cấp Pending). Kỳ khoá KHÔNG thuộc cờ này (API báo khi bấm).
--         DecideRoute = 'Hr' khi có ta.<loại>.approve, ngược lại 'Me' (chỉ khi CanDecide = 1).
--         DetailScope = 'hr' khi có ta.<loại>.view; 'me' khi sp_*_GetById @AsHr = 0 sẽ hiện đơn (chủ đơn, người được giao,
--                       người có ta.<loại>.approve — R5); ngược lại NULL.
--       Fail closed (không dòng nào): người gọi NULL / không hoạt động; @EmployeeIds NULL, không phải JSON, không có GUID hợp lệ
--       hoặc quá 100 GUID khác nhau; ngày NULL, @ToDate < @FromDate hoặc quá 31 ngày.
-- Phụ thuộc: 20261206_0181 (fn_Ta_RosterDayMinutes, fn_Ta_RosterLeaveDayMinutes), 20261204_0100 (fn_Ta_CanSee),
--            20261130_0080 (fn_Hrm_AllowedLegalEntities), 20261205_0169 (Ta_RequestApprovalSteps).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL. Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_RosterRequests_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    -- Mảng JSON các GUID nhân viên của trang (tối đa 100).
    @EmployeeIds NVARCHAR(MAX) = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Ok BIT = CASE
        WHEN @CurrentUserId IS NULL
          OR NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1) THEN 0
        WHEN @EmployeeIds IS NULL OR ISJSON(@EmployeeIds) = 0 THEN 0
        WHEN @FromDate IS NULL OR @ToDate IS NULL OR @ToDate < @FromDate OR DATEDIFF(DAY, @FromDate, @ToDate) > 30 THEN 0
        ELSE 1 END;

    -- Nhân viên được xin: chỉ các phần tử là GUID hợp lệ; không có hoặc quá 100 → không đoán, không trả gì.
    DECLARE @Ids TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @Ok = 1
        INSERT @Ids ([Id])
        SELECT DISTINCT x.[Id]
        FROM OPENJSON(@EmployeeIds) j
        CROSS APPLY (SELECT TRY_CONVERT(UNIQUEIDENTIFIER, j.[value]) AS [Id]) x
        WHERE x.[Id] IS NOT NULL;
    IF NOT EXISTS (SELECT 1 FROM @Ids) OR (SELECT COUNT(1) FROM @Ids) > 100
        SET @Ok = 0;

    -- Nhân viên người gọi thấy được trên lịch (ở pháp nhân của nhân viên).
    DECLARE @Employees TABLE ([EmployeeId] UNIQUEIDENTIFIER PRIMARY KEY, [LegalEntityId] UNIQUEIDENTIFIER NOT NULL, [UserId] UNIQUEIDENTIFIER NULL);
    IF @Ok = 1
        INSERT @Employees ([EmployeeId], [LegalEntityId], [UserId])
        SELECT e.[Id], e.[LegalEntityId], e.[UserId]
        FROM [dbo].[Hrm_Employees] e
        JOIN @Ids i ON i.[Id] = e.[Id]
        CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.schedule.view', e.[LegalEntityId]) cs
        WHERE e.[IsDeleted] = 0;

    -- Tám tập quyền tính một lần: xem / duyệt theo từng loại đơn.
    DECLARE @LeaveView TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    DECLARE @LeaveApprove TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    DECLARE @MissionView TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    DECLARE @MissionApprove TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    DECLARE @OtView TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    DECLARE @OtApprove TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    DECLARE @LateEarlyView TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    DECLARE @LateEarlyApprove TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    IF EXISTS (SELECT 1 FROM @Employees)
    BEGIN
        INSERT @LeaveView SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.view') s;
        INSERT @LeaveApprove SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.approve') s;
        INSERT @MissionView SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.mission_request.view') s;
        INSERT @MissionApprove SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.mission_request.approve') s;
        INSERT @OtView SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.ot_request.view') s;
        INSERT @OtApprove SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.ot_request.approve') s;
        INSERT @LateEarlyView SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.late_early_request.view') s;
        INSERT @LateEarlyApprove SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.late_early_request.approve') s;
    END;

    SELECT x.[RequestType], x.[RequestId], x.[EmployeeId], x.[WorkDate], x.[Status], x.[StartAt], x.[EndAt], x.[Minutes], x.[RowVersion],
           f.[CanDecide],
           CAST(CASE WHEN f.[CanDecide] = 0 THEN NULL WHEN x.[HasApprove] = 1 THEN N'Hr' ELSE N'Me' END AS NVARCHAR(2)) AS [DecideRoute],
           CAST(CASE WHEN x.[HasView] = 1 THEN N'hr'
                     WHEN x.[OwnerUserId] = @CurrentUserId OR wi.[AssignedUserId] = @CurrentUserId OR x.[HasApprove] = 1 THEN N'me'
                END AS NVARCHAR(2)) AS [DetailScope],
           x.[Unit], x.[HalfDaySession], x.[PayType], x.[LeaveTypeName], x.[Mode], x.[Compensation], x.[LateInMinutes], x.[EarlyOutMinutes],
           x.[MissionKind]
    FROM (
        -- Nghỉ: phút / khoảng tính lại theo ca hiện tại (0181).
        SELECT CAST(N'Leave' AS NVARCHAR(10)) AS [RequestType], r.[Id] AS [RequestId], e.[EmployeeId], lm.[WorkDate],
               CAST(r.[Status] AS NVARCHAR(20)) AS [Status], CAST(lm.[StartAt] AS DATETIME2(0)) AS [StartAt], CAST(lm.[EndAt] AS DATETIME2(0)) AS [EndAt],
               CAST(lm.[Minutes] AS INT) AS [Minutes], r.[RowVersion], r.[LegalEntityId] AS [RequestLegalEntityId], r.[WorkflowInstanceId],
               e.[UserId] AS [OwnerUserId],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM @LeaveView p WHERE p.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT) AS [HasView],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM @LeaveApprove p WHERE p.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT) AS [HasApprove],
               CAST(lm.[Unit] AS NVARCHAR(10)) AS [Unit], CAST(lm.[HalfDaySession] AS NVARCHAR(2)) AS [HalfDaySession],
               -- Che loại phép theo pháp nhân của nhân viên (§6.3).
               CAST(CASE WHEN m.[CanSeeType] = 1 THEN t.[PayType] END AS NVARCHAR(20)) AS [PayType],
               CAST(CASE WHEN m.[CanSeeType] = 1 THEN t.[Name] END AS NVARCHAR(200)) AS [LeaveTypeName],
               CAST(NULL AS NVARCHAR(10)) AS [Mode], CAST(NULL AS NVARCHAR(10)) AS [Compensation],
               CAST(NULL AS INT) AS [LateInMinutes], CAST(NULL AS INT) AS [EarlyOutMinutes], CAST(NULL AS NVARCHAR(20)) AS [MissionKind]
        FROM @Employees e
        CROSS APPLY [dbo].[fn_Ta_RosterLeaveDayMinutes](e.[EmployeeId], @FromDate, @ToDate) lm
        JOIN [dbo].[Ta_LeaveRequests] r ON r.[Id] = lm.[LeaveRequestId]
        JOIN [dbo].[Ta_LeaveTypes] t ON t.[Id] = r.[LeaveTypeId]
        CROSS APPLY (SELECT CASE WHEN EXISTS (SELECT 1 FROM @LeaveView p WHERE p.[LegalEntityId] = e.[LegalEntityId]) THEN 1 ELSE 0 END AS [CanSeeType]) m

        UNION ALL

        -- Công tác: các khoảng của đơn trong ngày công.
        SELECT N'Mission', r.[Id], e.[EmployeeId], d.[WorkDate], r.[Status], d.[StartAt], d.[EndAt], d.[Minutes], r.[RowVersion],
               r.[LegalEntityId], r.[WorkflowInstanceId], e.[UserId],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM @MissionView p WHERE p.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT),
               CAST(CASE WHEN EXISTS (SELECT 1 FROM @MissionApprove p WHERE p.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT),
               r.[Unit], NULL, NULL, NULL, NULL, NULL, NULL, NULL, r.[MissionKind]
        FROM @Employees e
        JOIN [dbo].[Ta_MissionRequests] r ON r.[EmployeeId] = e.[EmployeeId]
        CROSS APPLY (SELECT i.[WorkDate], MIN(i.[StartAt]) AS [StartAt], MAX(i.[EndAt]) AS [EndAt], SUM(i.[Minutes]) AS [Minutes]
                     FROM [dbo].[Ta_MissionRequestIntervals] i
                     WHERE i.[MissionRequestId] = r.[Id] AND i.[WorkDate] BETWEEN @FromDate AND @ToDate
                     GROUP BY i.[WorkDate]) d
        WHERE r.[Status] IN (N'Submitted', N'Approved')
          AND r.[FromDate] <= @ToDate AND r.[ToDate] >= @FromDate

        UNION ALL

        -- OT: số phút đăng ký như fn_Ta_OtRequest_List; ByHour không có giờ bắt đầu / kết thúc.
        SELECT N'Ot', r.[Id], e.[EmployeeId], r.[WorkDate], r.[Status], r.[StartAt], r.[EndAt],
               CASE WHEN r.[Mode] = N'TimeRange' THEN DATEDIFF(MINUTE, r.[StartAt], r.[EndAt])
                    ELSE CAST(ROUND((ISNULL(r.[BeforeNonOtHours], 0) + ISNULL(r.[CenterNonOtHours], 0) + ISNULL(r.[AfterNonOtHours], 0)) * 60, 0) AS INT)
               END,
               r.[RowVersion], r.[LegalEntityId], r.[WorkflowInstanceId], e.[UserId],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM @OtView p WHERE p.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT),
               CAST(CASE WHEN EXISTS (SELECT 1 FROM @OtApprove p WHERE p.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT),
               NULL, NULL, NULL, NULL, r.[Mode], r.[Compensation], NULL, NULL, NULL
        FROM @Employees e
        JOIN [dbo].[Ta_OtRequests] r ON r.[EmployeeId] = e.[EmployeeId]
        WHERE r.[Status] IN (N'Submitted', N'Approved')
          AND r.[WorkDate] BETWEEN @FromDate AND @ToDate

        UNION ALL

        -- Trễ / sớm (R6): mỗi ngày của đơn trong khoảng có giờ chuẩn (kể cả ngày lễ).
        SELECT N'LateEarly', r.[Id], e.[EmployeeId], d.[WorkDate], r.[Status], NULL, NULL, r.[LateInMinutes] + r.[EarlyOutMinutes],
               r.[RowVersion], r.[LegalEntityId], r.[WorkflowInstanceId], e.[UserId],
               CAST(CASE WHEN EXISTS (SELECT 1 FROM @LateEarlyView p WHERE p.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT),
               CAST(CASE WHEN EXISTS (SELECT 1 FROM @LateEarlyApprove p WHERE p.[LegalEntityId] = r.[LegalEntityId]) THEN 1 ELSE 0 END AS BIT),
               NULL, NULL, NULL, NULL, NULL, NULL, r.[LateInMinutes], r.[EarlyOutMinutes], NULL
        FROM @Employees e
        CROSS APPLY [dbo].[fn_Ta_RosterDayMinutes](e.[EmployeeId], @FromDate, @ToDate) d
        JOIN [dbo].[Ta_LateEarlyRequests] r ON r.[EmployeeId] = e.[EmployeeId] AND d.[WorkDate] BETWEEN r.[FromDate] AND r.[ToDate]
        WHERE r.[Status] IN (N'Submitted', N'Approved')
          AND d.[RequiredMinutes] > 0
    ) x
    LEFT JOIN [dbo].[Wf_Instances] wi ON wi.[Id] = x.[WorkflowInstanceId]
    -- CanDecide: các bước chặn của TaApprovalKernel.DecideAsync, trừ phiên bản dòng (client gửi) và kỳ khoá (API báo khi bấm).
    CROSS APPLY (SELECT CAST(CASE
            WHEN x.[Status] = N'Submitted'
             AND wi.[Status] = N'Pending'
             AND (x.[OwnerUserId] IS NULL OR x.[OwnerUserId] <> @CurrentUserId)
             AND (wi.[AssignedUserId] = @CurrentUserId OR x.[HasApprove] = 1)
             AND NOT EXISTS (SELECT 1 FROM [dbo].[Ta_RequestApprovalSteps] s
                             WHERE s.[WorkflowInstanceId] = wi.[Id] AND s.[DecidedByUserId] = @CurrentUserId)
             AND (NOT EXISTS (SELECT 1 FROM [dbo].[Ta_RequestApprovalSteps] s WHERE s.[WorkflowInstanceId] = wi.[Id])
                  OR EXISTS (SELECT 1 FROM [dbo].[Ta_RequestApprovalSteps] s WHERE s.[WorkflowInstanceId] = wi.[Id] AND s.[Status] = N'Pending'))
            THEN 1 ELSE 0 END AS BIT) AS [CanDecide]) f
    ORDER BY x.[EmployeeId], x.[WorkDate], x.[RequestType], x.[StartAt];
END;
GO

PRINT '--- Migration 20261206_0182 completed ---';
GO
