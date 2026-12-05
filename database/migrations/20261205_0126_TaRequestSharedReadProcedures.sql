-- =========================================================================
-- MIGRATION: 20261205_0126_TaRequestSharedReadProcedures.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4; ticket T22 — đơn công tác; phần dùng chung mọi loại đơn)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.4, §6, §8 ("Chờ tôi duyệt", "Của tôi")
-- Mô tả:
--   1. sp_Ta_Request_Inbox_GetList (thay bản của 0113) — hộp "Chờ tôi duyệt" thêm nhánh ĐƠN CÔNG TÁC và tham số
--      @RequestType để lọc theo loại đơn. Cùng bộ cột; với đơn công tác: Title = loại công tác (Domestic / Overseas / Wfh),
--      Reason = mục đích, TotalDays = NULL. Loại đơn mới: thêm một nhánh UNION ALL (migration mới).
--   2. sp_Ta_Request_GetMine — "đơn của tôi": đơn nghỉ và đơn công tác của chính người đăng nhập trong MỘT danh sách,
--      lọc theo loại đơn / trạng thái. SP không nhận mã nhân viên.
--   3. sp_Ta_Request_Attachment_GetList — tệp đính kèm của một đơn (nghỉ hoặc công tác), chỉ trả khi người gọi xem được
--      đơn: đường HR cần quyền xem của loại đơn tại pháp nhân của đơn; tự phục vụ là chủ đơn, người duyệt được giao hoặc
--      người có quyền duyệt thay. Cũng là căn cứ cấp quyền TẢI tệp (service chỉ mở tệp có trong danh sách này).
-- Phụ thuộc: 0113 (fn_Ta_LeaveRequest_List), 0125 (fn_Ta_MissionRequest_List), 0080 (fn_Hrm_AllowedLegalEntities), 0010 (Doc_Documents).
-- Phạm vi: @CurrentUserId NULL / tài khoản Inactive → không trả dữ liệu (fail-closed).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0126: TA request shared read procedures ---';
GO

-- =========================================================================
-- PHẦN 1: hộp "Chờ tôi duyệt" — đơn nghỉ + đơn công tác
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Request_Inbox_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    -- NULL = mọi loại đơn; Leave | Mission = chỉ loại đó.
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

-- =========================================================================
-- PHẦN 3: tệp đính kèm của một đơn (kiểm quyền xem đơn)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Request_Attachment_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    -- Leave | Mission
    @RequestType NVARCHAR(20) = NULL,
    @RequestId UNIQUEIDENTIFIER = NULL,
    -- 1 = đường HR (cần quyền xem của loại đơn tại pháp nhân của đơn); 0 = tự phục vụ.
    @AsHr BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @LegalEntityId UNIQUEIDENTIFIER, @EmployeeUserId UNIQUEIDENTIFIER, @AssignedUserId UNIQUEIDENTIFIER,
            @AttachmentsJson NVARCHAR(2000), @ViewPermission NVARCHAR(100), @ApprovePermission NVARCHAR(100);
    DECLARE @Visible BIT = 0;

    IF @CurrentUserId IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
    BEGIN
        IF @RequestType = N'Leave'
            SELECT @LegalEntityId = r.[LegalEntityId], @EmployeeUserId = r.[EmployeeUserId], @AssignedUserId = r.[WorkflowAssignedUserId],
                   @AttachmentsJson = r.[AttachmentDocumentIdsJson],
                   @ViewPermission = N'ta.leave_request.view', @ApprovePermission = N'ta.leave_request.approve'
            FROM [dbo].[fn_Ta_LeaveRequest_List]() r WHERE r.[Id] = @RequestId;
        ELSE IF @RequestType = N'Mission'
            SELECT @LegalEntityId = m.[LegalEntityId], @EmployeeUserId = m.[EmployeeUserId], @AssignedUserId = m.[WorkflowAssignedUserId],
                   @AttachmentsJson = m.[AttachmentDocumentIdsJson],
                   @ViewPermission = N'ta.mission_request.view', @ApprovePermission = N'ta.mission_request.approve'
            FROM [dbo].[fn_Ta_MissionRequest_List]() m WHERE m.[Id] = @RequestId;
    END;

    IF @LegalEntityId IS NOT NULL
    BEGIN
        -- Cùng quy tắc xem với sp_Ta_LeaveRequest_GetById / sp_Ta_MissionRequest_GetById.
        IF @AsHr = 1
        BEGIN
            IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, @ViewPermission) s WHERE s.[LegalEntityId] = @LegalEntityId) SET @Visible = 1;
        END
        ELSE IF @EmployeeUserId = @CurrentUserId OR @AssignedUserId = @CurrentUserId
            SET @Visible = 1;
        ELSE IF EXISTS (SELECT 1 FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, @ApprovePermission) s WHERE s.[LegalEntityId] = @LegalEntityId)
            SET @Visible = 1;
    END;

    SELECT d.[Id] AS [DocumentId], d.[OriginalFileName] AS [FileName], d.[ContentType], d.[FileSizeBytes], d.[CreatedAtUtc] AS [UploadedAtUtc]
    FROM OPENJSON(ISNULL(@AttachmentsJson, N'[]')) j
    JOIN [dbo].[Doc_Documents] d ON d.[Id] = TRY_CONVERT(UNIQUEIDENTIFIER, j.[value])
    WHERE @Visible = 1
      AND d.[IsDeleted] = 0
      AND d.[DocumentType] = N'TaRequestAttachment'
      -- Tệp phải thuộc đúng pháp nhân của đơn.
      AND d.[LegalEntityId] = @LegalEntityId
    ORDER BY d.[CreatedAtUtc], d.[Id];
END;
GO

PRINT '--- Migration 20261205_0126 completed ---';
GO
