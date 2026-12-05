-- =========================================================================
-- MIGRATION: 20261205_0135_TaCalcRunQueueRead.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T17 "Tính lại nền và theo dõi lần chạy")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §4.2 (lô 200 nhân viên), §5.2; notes 11 §5 (mục 1–3, 10)
-- Mô tả:
--   IX_Ta_CalcRuns_Open                     chỉ mục lọc cho lần chạy Queued / Running: worker nhận lần chạy chờ lâu nhất
--                                          (UPDATE TOP (1) … WITH (UPDLOCK, READPAST)) và tìm lần chạy kẹt mà không quét bảng.
--   sp_Ta_CalcRun_GetPaged                 danh sách lần chạy, mới nhất trước, CHỈ của pháp nhân mà @CurrentUserId có quyền
--                                          ta.timecard.manage (fail-closed: NULL / không tồn tại / bị khóa → rỗng). Trả phạm vi
--                                          (danh sách / đơn vị / cả pháp nhân) đọc từ ParametersJson và lỗi đọc từ ErrorJson
--                                          (code, message cho HR, lô lỗi / tổng số lô) — không trả chi tiết kỹ thuật.
--   sp_Ta_CalcRun_ScopeEmployees_GetList   nhân viên thuộc phạm vi một lần chạy (cả pháp nhân, hoặc một đơn vị kèm đơn vị con)
--                                          trong khoảng ngày: cùng điều kiện với engine khi danh sách rỗng (sp_Ta_Timecard_Calc_Context
--                                          — hợp đồng tại pháp nhân giao với khoảng ngày, hoặc chưa có hợp đồng nào và chưa nghỉ việc)
--                                          CỘNG nhân viên còn ngày công chưa xoá trong khoảng (để engine xoá mềm ngày không còn hiệu lực).
--                                          Đơn vị: phân công công tác giao với khoảng ngày, hoặc ngày công đã lưu thuộc đơn vị.
--                                          Fail-closed: người xử lý không có ta.timecard.view tại pháp nhân → rỗng.
-- Phụ thuộc: 0098 (Ta_CalcRuns, Ta_TimecardDays), 0100 (fn_Ta_CanSee), fn_Hrm_AllowedLegalEntities.
-- Safety: Idempotent (IF NOT EXISTS / CREATE OR ALTER), không NOLOCK, không dynamic SQL. Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0135: TA calc run queue + run list read ---';
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Ta_CalcRuns_Open' AND [object_id] = OBJECT_ID(N'[dbo].[Ta_CalcRuns]'))
BEGIN
    CREATE NONCLUSTERED INDEX [IX_Ta_CalcRuns_Open]
        ON [dbo].[Ta_CalcRuns] ([Status], [CreatedAtUtc], [Id]) INCLUDE ([StartedAtUtc])
        WHERE [Status] IN (N'Queued', N'Running');
END;
GO

-- =========================================================================
-- Danh sách lần chạy (mới nhất trước)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_CalcRun_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @Status NVARCHAR(20) = NULL,                 -- Queued | Running | Succeeded | Failed | Skipped; NULL = mọi trạng thái
    @Trigger NVARCHAR(20) = NULL,                -- Manual | Nightly | RequestApproved | LogChanged; NULL = mọi nguồn
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 100 SET @PageSize = 100;
    SET @Status = NULLIF(LTRIM(RTRIM(@Status)), N'');
    SET @Trigger = NULLIF(LTRIM(RTRIM(@Trigger)), N'');

    -- Pháp nhân được quản lý (fn_Hrm_AllowedLegalEntities đã fail-closed với người dùng NULL / không tồn tại / bị khóa).
    DECLARE @Managed TABLE ([LegalEntityId] UNIQUEIDENTIFIER PRIMARY KEY);
    INSERT @Managed ([LegalEntityId])
    SELECT s.[LegalEntityId]
    FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.timecard.manage') s
    WHERE @LegalEntityId IS NULL OR s.[LegalEntityId] = @LegalEntityId;

    SELECT r.[Id], r.[CreatedAtUtc]
    INTO #runs
    FROM [dbo].[Ta_CalcRuns] r
    JOIN @Managed m ON m.[LegalEntityId] = r.[LegalEntityId]
    WHERE (@Status IS NULL OR r.[Status] = @Status)
      AND (@Trigger IS NULL OR r.[Trigger] = @Trigger);

    SELECT @TotalCount = COUNT(1) FROM #runs;

    SELECT r.[Id], r.[Trigger], r.[Status], r.[LegalEntityId], le.[Name] AS [LegalEntityName], r.[FromDate], r.[ToDate],
           CASE WHEN p.[EmployeeIdsJson] IS NOT NULL THEN N'Employees'
                WHEN p.[OrgUnitId] IS NOT NULL THEN N'OrgUnit'
                ELSE N'LegalEntity' END AS [ScopeKind],
           CASE WHEN p.[EmployeeIdsJson] IS NOT NULL THEN (SELECT COUNT(1) FROM OPENJSON(p.[EmployeeIdsJson])) END AS [ScopeEmployeeCount],
           CASE WHEN p.[EmployeeIdsJson] IS NULL THEN p.[OrgUnitId] END AS [ScopeOrgUnitId],
           CASE WHEN p.[EmployeeIdsJson] IS NULL THEN ou.[Name] END AS [ScopeOrgUnitName],
           r.[EmployeeCount], r.[DayRowCount], r.[CreatedAtUtc], r.[StartedAtUtc], r.[FinishedAtUtc], r.[DurationMs],
           r.[RequestedByUserId], u.[FullName] AS [RequestedByName],
           e.[ErrorCode], e.[ErrorMessage], e.[FailedBatch], e.[BatchCount]
    FROM (SELECT x.[Id] FROM #runs x ORDER BY x.[CreatedAtUtc] DESC, x.[Id] DESC
          OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY) pg
    JOIN [dbo].[Ta_CalcRuns] r ON r.[Id] = pg.[Id]
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = r.[LegalEntityId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = r.[RequestedByUserId]
    OUTER APPLY (SELECT CASE WHEN ISJSON(r.[ParametersJson]) = 1 THEN JSON_QUERY(r.[ParametersJson], N'$.employeeIds') END AS [EmployeeIdsJson],
                        CASE WHEN ISJSON(r.[ParametersJson]) = 1 THEN TRY_CAST(JSON_VALUE(r.[ParametersJson], N'$.orgUnitId') AS UNIQUEIDENTIFIER) END AS [OrgUnitId]) p
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = p.[OrgUnitId]
    OUTER APPLY (SELECT CASE WHEN ISJSON(r.[ErrorJson]) = 1 THEN JSON_VALUE(r.[ErrorJson], N'$.code') END AS [ErrorCode],
                        CASE WHEN ISJSON(r.[ErrorJson]) = 1 THEN JSON_VALUE(r.[ErrorJson], N'$.message') END AS [ErrorMessage],
                        CASE WHEN ISJSON(r.[ErrorJson]) = 1 THEN TRY_CAST(JSON_VALUE(r.[ErrorJson], N'$.batch') AS INT) END AS [FailedBatch],
                        CASE WHEN ISJSON(r.[ErrorJson]) = 1 THEN TRY_CAST(JSON_VALUE(r.[ErrorJson], N'$.batches') AS INT) END AS [BatchCount]) e
    ORDER BY r.[CreatedAtUtc] DESC, r.[Id] DESC;
END;
GO

-- =========================================================================
-- Nhân viên thuộc phạm vi một lần chạy
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_CalcRun_ScopeEmployees_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,      -- người xử lý: người yêu cầu hoặc tài khoản dịch vụ tính công
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,          -- NULL = cả pháp nhân; có giá trị = đơn vị này và mọi đơn vị con
    @FromDate DATE = NULL,
    @ToDate DATE = NULL                          -- tối đa 62 ngày
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Allowed BIT = CASE
        WHEN @LegalEntityId IS NULL OR @FromDate IS NULL OR @ToDate IS NULL OR @ToDate < @FromDate OR DATEDIFF(DAY, @FromDate, @ToDate) > 61 THEN 0
        WHEN EXISTS (SELECT 1 FROM [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', @LegalEntityId)) THEN 1
        ELSE 0 END;

    DECLARE @Units TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @OrgUnitId IS NOT NULL AND @Allowed = 1
    BEGIN
        ;WITH tree AS (
            SELECT u.[Id], 0 AS [Depth] FROM [dbo].[Org_Units] u WHERE u.[Id] = @OrgUnitId AND u.[LegalEntityId] = @LegalEntityId
            UNION ALL
            SELECT c.[Id], t.[Depth] + 1 FROM [dbo].[Org_Units] c JOIN tree t ON c.[ParentOrgUnitId] = t.[Id] WHERE t.[Depth] < 30
        )
        INSERT @Units ([Id]) SELECT DISTINCT [Id] FROM tree;
    END;

    SELECT e.[Id] AS [EmployeeId]
    FROM [dbo].[Hrm_Employees] e
    WHERE @Allowed = 1
      AND e.[IsDeleted] = 0
      AND (EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] m
                   WHERE m.[EmployeeId] = e.[Id] AND m.[LegalEntityId] = @LegalEntityId
                     AND m.[StartDate] <= @ToDate AND (m.[EndDate] IS NULL OR m.[EndDate] >= @FromDate))
           OR (NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] m WHERE m.[EmployeeId] = e.[Id])
               AND e.[LegalEntityId] = @LegalEntityId AND e.[Status] <> N'Resigned')
           OR EXISTS (SELECT 1 FROM [dbo].[Ta_TimecardDays] d
                      WHERE d.[EmployeeId] = e.[Id] AND d.[LegalEntityId] = @LegalEntityId AND d.[IsDeleted] = 0
                        AND d.[WorkDate] BETWEEN @FromDate AND @ToDate))
      AND (@OrgUnitId IS NULL
           OR EXISTS (SELECT 1 FROM [dbo].[Hrm_WorkAssignments] w
                      JOIN @Units un ON un.[Id] = w.[OrgUnitId]
                      WHERE w.[EmployeeId] = e.[Id] AND w.[EffectiveFrom] <= @ToDate AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @FromDate))
           OR EXISTS (SELECT 1 FROM [dbo].[Ta_TimecardDays] d
                      JOIN @Units un ON un.[Id] = d.[OrgUnitId]
                      WHERE d.[EmployeeId] = e.[Id] AND d.[LegalEntityId] = @LegalEntityId AND d.[IsDeleted] = 0
                        AND d.[WorkDate] BETWEEN @FromDate AND @ToDate))
    ORDER BY e.[EmployeeCode], e.[Id];
END;
GO
