-- =========================================================================
-- MIGRATION: 20261205_0170_TaApprovalLevelReadProcedures.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T29 — cấp duyệt bổ sung theo điều kiện)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4 (TA-DEC-04), §6 (ta.setup.view / ta.setup.manage)
-- Mô tả:
--   1. sp_Ta_ApprovalLevelRule_GetPaged — danh sách quy tắc cấp duyệt bổ sung cho màn cấu hình: chỉ pháp nhân mà người dùng
--      có ta.setup.view; cờ CanManage = có ta.setup.manage tại pháp nhân của quy tắc.
--   2. sp_Ta_Request_Inbox_GetList (thay bản của 0167) — thêm cột ApprovalLevel / ApprovalLevelCount / ApprovalLevelName
--      (cấp đang chờ trong chuỗi cấp đã chốt ở Ta_RequestApprovalSteps). Ai thấy đơn trong hộp không đổi: vẫn theo người
--      được giao trên Wf_Instances (cấp bổ sung giao người duyệt của cấp đó) hoặc quyền duyệt thay khi chưa giao ai.
-- Phụ thuộc: 0169 (Ta_ApprovalLevelRules, Ta_RequestApprovalSteps), 0167 (fn_Ta_LateEarlyRequest_List và các fn_Ta_*_List khác),
--            fn_Hrm_AllowedLegalEntities.
-- Safety: CREATE OR ALTER, chỉ đọc, sắp xếp theo whitelist, không dynamic SQL, không NOLOCK.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0170: TA approval level read procedures ---';
GO

-- =========================================================================
-- PHẦN 1: QUY TẮC CẤP DUYỆT BỔ SUNG — danh sách
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_ApprovalLevelRule_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    -- Leave | Mission | Ot | LateEarly | Explanation; NULL = mọi loại.
    @RequestType NVARCHAR(20) = NULL,
    @IsActive BIT = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 50,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 50;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    DECLARE @Active BIT = CASE WHEN @CurrentUserId IS NOT NULL
                                    AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
                               THEN 1 ELSE 0 END;

    SELECT r.[Id], r.[LegalEntityId], le.[Name] AS [LegalEntityName], r.[RequestType], r.[ConditionType], r.[Threshold],
           r.[ApproverEmployeeId], e.[EmployeeCode] AS [ApproverEmployeeCode],
           NULLIF(LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))), N'') AS [ApproverName],
           CAST(CASE WHEN r.[ApproverEmployeeId] IS NOT NULL
                          AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] au WHERE au.[Id] = e.[UserId] AND au.[IsActive] = 1 AND e.[IsDeleted] = 0)
                     THEN 1 ELSE 0 END AS BIT) AS [ApproverHasNoAccount],
           r.[SortOrder], r.[IsActive], r.[Note],
           CAST(CASE WHEN r.[LegalEntityId] IN (SELECT m.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.setup.manage') m)
                     THEN 1 ELSE 0 END AS BIT) AS [CanManage],
           r.[CreatedAtUtc], r.[UpdatedAtUtc], r.[RowVersion]
    INTO #rows
    FROM [dbo].[Ta_ApprovalLevelRules] r
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    LEFT JOIN [dbo].[Hrm_Employees] e ON e.[Id] = r.[ApproverEmployeeId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    WHERE @Active = 1
      AND r.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.setup.view') s)
      AND (@LegalEntityId IS NULL OR r.[LegalEntityId] = @LegalEntityId)
      AND (@RequestType IS NULL OR r.[RequestType] = @RequestType)
      AND (@IsActive IS NULL OR r.[IsActive] = @IsActive);

    IF @Search IS NOT NULL
        DELETE FROM #rows
        WHERE NOT (ISNULL([ApproverName], N'') LIKE @Search OR ISNULL([ApproverEmployeeCode], N'') LIKE @Search OR ISNULL([Note], N'') LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #rows;

    SELECT [Id], [LegalEntityId], [LegalEntityName], [RequestType], [ConditionType], [Threshold], [ApproverEmployeeId], [ApproverEmployeeCode],
           [ApproverName], [ApproverHasNoAccount], [SortOrder], [IsActive], [Note], [CanManage], [CreatedAtUtc], [UpdatedAtUtc], [RowVersion]
    FROM #rows
    ORDER BY
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'ASC' THEN [LegalEntityName] END ASC,
        CASE WHEN @SortBy = N'LegalEntityName' AND @Dir = N'DESC' THEN [LegalEntityName] END DESC,
        CASE WHEN @SortBy = N'RequestType' AND @Dir = N'ASC' THEN [RequestType] END ASC,
        CASE WHEN @SortBy = N'RequestType' AND @Dir = N'DESC' THEN [RequestType] END DESC,
        CASE WHEN @SortBy = N'SortOrder' AND @Dir = N'ASC' THEN [SortOrder] END ASC,
        CASE WHEN @SortBy = N'SortOrder' AND @Dir = N'DESC' THEN [SortOrder] END DESC,
        CASE WHEN @SortBy = N'ApproverName' AND @Dir = N'ASC' THEN [ApproverName] END ASC,
        CASE WHEN @SortBy = N'ApproverName' AND @Dir = N'DESC' THEN [ApproverName] END DESC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @Dir = N'ASC' THEN ISNULL([UpdatedAtUtc], [CreatedAtUtc]) END ASC,
        CASE WHEN @SortBy = N'UpdatedAtUtc' AND @Dir = N'DESC' THEN ISNULL([UpdatedAtUtc], [CreatedAtUtc]) END DESC,
        [LegalEntityName], [RequestType], [SortOrder], [CreatedAtUtc], [Id]
    OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY;
END;
GO

-- =========================================================================
-- PHẦN 2: HỘP "CHỜ TÔI DUYỆT" — thêm cấp đang chờ của đơn nhiều cấp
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
           x.[TotalDays], x.[TotalMinutes], x.[LateInMinutes], x.[EarlyOutMinutes], x.[Reason], x.[SubmittedAtUtc], x.[AssignedToMe], x.[RowVersion],
           -- T29: cấp đang chờ / tổng số cấp đã chốt; đơn một cấp không có dòng bước → 1 / 1.
           ISNULL(lv.[ApprovalLevel], 1) AS [ApprovalLevel], CASE WHEN lv.[ApprovalLevelCount] > 0 THEN lv.[ApprovalLevelCount] ELSE 1 END AS [ApprovalLevelCount],
           lv.[ApprovalLevelName]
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
    OUTER APPLY (
        SELECT MAX(CASE WHEN s.[Status] = N'Pending' THEN s.[LevelNo] END) AS [ApprovalLevel],
               COUNT(1) AS [ApprovalLevelCount],
               MAX(CASE WHEN s.[Status] = N'Pending' THEN s.[Description] END) AS [ApprovalLevelName]
        FROM [dbo].[Ta_RequestApprovalSteps] s
        WHERE s.[RequestType] = x.[RequestType] AND s.[RequestId] = x.[RequestId]
    ) lv
    WHERE @Active = 1
    ORDER BY x.[SubmittedAtUtc], x.[RequestId];
END;
GO

PRINT '--- Migration 20261205_0170 completed ---';
GO
