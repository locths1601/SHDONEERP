-- =========================================================================
-- MIGRATION: 20261206_0183_TaRosterSummary.sql
-- Module: TA — Chấm công & Nghỉ phép (roster tổng hợp, Task 3: dòng tổng theo ngày cho toàn bộ tập đã lọc)
-- Thiết kế: docs/superpowers/specs/2026-12-06-ta-roster-overlay-design.md §6.1 (mục 3), §7; kế hoạch R2, R7.
-- Mô tả:
--   sp_Ta_Schedule_RosterSummary_Get  cùng bộ lọc với sp_Ta_Schedule_Roster_GetPaged (0181; điều kiện lọc nhân viên chép nguyên văn,
--       nên EmployeeCount = @TotalCount của roster), luôn trả ba tập kết quả:
--       RS1 (một dòng)        EmployeeCount, TooLarge, MaxEmployees (= 500). Đầu vào sai → (0, 0, 500).
--       RS2 (một dòng / ngày) WorkDate, ScheduledCount, WorkingCount, OnLeaveSureCount, MissionCount, MaybeAbsentCount,
--                             OtApprovedMinutes, OtPendingMinutes, PlannedMinutes, PlannedMinutesAtRisk.
--       RS3                   WorkDate, ShiftCode, Count — ngày đang có hợp đồng có mã ca đã resolve, mọi loại ngày.
--       RS2 / RS3 rỗng khi đầu vào sai hoặc TooLarge (tập lọc > MaxEmployees): không đếm sai âm thầm.
--       Mỗi (nhân viên, ngày), R = RequiredMinutes (fn_Ta_RosterDayMinutes), A = MIN(R, Σ phút nghỉ Approved), P = Σ phút nghỉ
--       Submitted (fn_Ta_RosterLeaveDayMinutes — tính lại theo ca hiện tại, R2):
--         có ca          ⇔ R > 0 AND không phải ngày lễ
--         nghỉ chắc      ⇔ có ca AND A >= R;          đi làm = có ca AND không nghỉ chắc
--         công tác       ⇔ đi làm AND có khoảng công tác Approved trong ngày (mọi MissionKind)
--         có thể vắng    ⇔ đi làm AND A + P >= R
--         giờ kế hoạch   = có ca ? R − A : 0;         có thể mất = MIN(giờ kế hoạch, P)
--       OT: tổng phút đăng ký (công thức RequestedMinutes như 0182 / fn_Ta_OtRequest_List) của đơn Approved / Submitted theo WorkDate.
--       Chỗ để sau thêm RequiredHeadcount cạnh WorkingCount (spec 6.1.3): chưa thêm gì.
-- Phụ thuộc: 20261206_0181 (fn_Ta_RosterDayMinutes, fn_Ta_RosterLeaveDayMinutes, bộ lọc roster), 20261204_0100 (fn_Ta_CanSee).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL. Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_RosterSummary_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @FromDate DATE,
    @ToDate DATE,
    @EmployeeIds NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- Trần của dòng tổng (spec §6.1.3, đo lại ở §7): tập lọc lớn hơn thì trả cờ TooLarge, không đếm.
    DECLARE @MaxEmployees INT = 500;
    DECLARE @EmployeeCount INT = 0;
    -- Đầu vào như roster: ngày NULL / ngược / quá 31 ngày, danh sách nhân viên không phải JSON → không đoán, không đếm.
    DECLARE @Valid BIT = CASE
        WHEN @FromDate IS NULL OR @ToDate IS NULL OR @ToDate < @FromDate OR DATEDIFF(DAY, @FromDate, @ToDate) > 30 THEN 0
        WHEN @EmployeeIds IS NOT NULL AND ISJSON(@EmployeeIds) = 0 THEN 0
        ELSE 1 END;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;

    CREATE TABLE #emp ([EmployeeId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    CREATE TABLE #day (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [ShiftCode] NVARCHAR(50) NULL,
        [IsEmployed] BIT NOT NULL,
        [IsHoliday] BIT NOT NULL,
        [RequiredMinutes] INT NOT NULL,
        [ApprovedLeaveMinutes] INT NOT NULL DEFAULT 0,
        [PendingLeaveMinutes] INT NOT NULL DEFAULT 0,
        [HasMission] BIT NOT NULL DEFAULT 0,
        PRIMARY KEY ([EmployeeId], [WorkDate]));
    DECLARE @Dates TABLE ([WorkDate] DATE PRIMARY KEY);

    IF @Valid = 1
    BEGIN
        -- Nhân viên được xin (T40): chỉ các phần tử là GUID hợp lệ.
        DECLARE @Ids TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
        IF @EmployeeIds IS NOT NULL
            INSERT @Ids ([Id])
            SELECT DISTINCT x.[Id]
            FROM OPENJSON(@EmployeeIds) j
            CROSS APPLY (SELECT TRY_CONVERT(UNIQUEIDENTIFIER, j.[value]) AS [Id]) x
            WHERE x.[Id] IS NOT NULL;

        -- Đơn vị được chọn + toàn bộ đơn vị con
        DECLARE @Units TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
        IF @OrgUnitId IS NOT NULL
        BEGIN
            ;WITH tree AS (
                SELECT u.[Id], 0 AS [Depth] FROM [dbo].[Org_Units] u WHERE u.[Id] = @OrgUnitId
                UNION ALL
                SELECT c.[Id], t.[Depth] + 1 FROM [dbo].[Org_Units] c JOIN tree t ON c.[ParentOrgUnitId] = t.[Id] WHERE t.[Depth] < 30
            )
            INSERT @Units ([Id]) SELECT DISTINCT [Id] FROM tree;
        END;

        -- Bộ lọc nhân viên của sp_Ta_Schedule_Roster_GetPaged (0181), nguyên văn FROM / JOIN / WHERE.
        INSERT #emp ([EmployeeId])
        SELECT e.[Id]
        FROM [dbo].[Hrm_Employees] e
        JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
        LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
        OUTER APPLY (SELECT TOP (1) w.[OrgUnitId], w.[BranchId], w.[DepartmentName], w.[PositionTitle]
                     FROM [dbo].[Hrm_WorkAssignments] w
                     WHERE w.[EmployeeId] = e.[Id] AND w.[EffectiveFrom] <= @ToDate AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @FromDate)
                     ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC) wa
        LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
        LEFT JOIN [dbo].[Org_Branches] br ON br.[Id] = COALESCE(wa.[BranchId], e.[BranchId])
        CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.schedule.view', e.[LegalEntityId]) v
        WHERE e.[IsDeleted] = 0
          AND (EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x
                       WHERE x.[EmployeeId] = e.[Id] AND x.[StartDate] <= @ToDate AND (x.[EndDate] IS NULL OR x.[EndDate] >= @FromDate))
               OR (NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x WHERE x.[EmployeeId] = e.[Id]) AND e.[Status] <> N'Resigned'))
          AND (@EmployeeIds IS NULL OR e.[Id] IN (SELECT i.[Id] FROM @Ids i))
          AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
          AND (@BranchId IS NULL OR COALESCE(wa.[BranchId], e.[BranchId]) = @BranchId)
          AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] IN (SELECT u.[Id] FROM @Units u))
          AND (@Search IS NULL OR e.[EmployeeCode] LIKE @Search OR pp.[LastName] + N' ' + pp.[FirstName] LIKE @Search);

        SELECT @EmployeeCount = COUNT(1) FROM #emp;
    END;

    -- RS1
    SELECT @EmployeeCount AS [EmployeeCount],
           CAST(CASE WHEN @EmployeeCount > @MaxEmployees THEN 1 ELSE 0 END AS BIT) AS [TooLarge],
           @MaxEmployees AS [MaxEmployees];

    IF @Valid = 1 AND @EmployeeCount <= @MaxEmployees
    BEGIN
        ;WITH n AS (
            SELECT 0 AS [I] UNION ALL SELECT [I] + 1 FROM n WHERE [I] < DATEDIFF(DAY, @FromDate, @ToDate)
        )
        INSERT @Dates ([WorkDate]) SELECT DATEADD(DAY, [I], @FromDate) FROM n;

        -- Một dòng / (nhân viên, ngày): giờ chuẩn theo định nghĩa của bộ tính công.
        INSERT #day ([EmployeeId], [WorkDate], [ShiftCode], [IsEmployed], [IsHoliday], [RequiredMinutes])
        SELECT e.[EmployeeId], d.[WorkDate], d.[ShiftCode], d.[IsEmployed], d.[IsHoliday], d.[RequiredMinutes]
        FROM #emp e
        CROSS APPLY [dbo].[fn_Ta_RosterDayMinutes](e.[EmployeeId], @FromDate, @ToDate) d;

        -- Phút nghỉ tính lại theo ca hiện tại; chỉ gọi hàm cho nhân viên có đơn nghỉ trong khoảng.
        UPDATE d SET d.[ApprovedLeaveMinutes] = l.[Approved], d.[PendingLeaveMinutes] = l.[Pending]
        FROM #day d
        JOIN (SELECT e.[EmployeeId], lm.[WorkDate],
                     SUM(CASE WHEN lm.[Status] = N'Approved' THEN lm.[Minutes] ELSE 0 END) AS [Approved],
                     SUM(CASE WHEN lm.[Status] = N'Submitted' THEN lm.[Minutes] ELSE 0 END) AS [Pending]
              FROM #emp e
              CROSS APPLY [dbo].[fn_Ta_RosterLeaveDayMinutes](e.[EmployeeId], @FromDate, @ToDate) lm
              WHERE EXISTS (SELECT 1 FROM [dbo].[Ta_LeaveRequests] r
                            WHERE r.[EmployeeId] = e.[EmployeeId] AND r.[Status] IN (N'Submitted', N'Approved')
                              AND r.[FromDate] <= @ToDate AND r.[ToDate] >= @FromDate)
              GROUP BY e.[EmployeeId], lm.[WorkDate]) l
          ON l.[EmployeeId] = d.[EmployeeId] AND l.[WorkDate] = d.[WorkDate];

        -- Công tác đã duyệt: có khoảng trong ngày công (mọi MissionKind).
        UPDATE d SET d.[HasMission] = 1
        FROM #day d
        WHERE EXISTS (SELECT 1
                      FROM [dbo].[Ta_MissionRequests] r
                      JOIN [dbo].[Ta_MissionRequestIntervals] i ON i.[MissionRequestId] = r.[Id]
                      WHERE r.[EmployeeId] = d.[EmployeeId] AND r.[Status] = N'Approved'
                        AND r.[FromDate] <= @ToDate AND r.[ToDate] >= @FromDate
                        AND i.[WorkDate] = d.[WorkDate]);
    END;

    -- RS2: chia nhóm theo ngày (rỗng khi đầu vào sai hoặc TooLarge vì @Dates rỗng).
    SELECT dt.[WorkDate],
           ISNULL(a.[ScheduledCount], 0) AS [ScheduledCount],
           ISNULL(a.[WorkingCount], 0) AS [WorkingCount],
           ISNULL(a.[OnLeaveSureCount], 0) AS [OnLeaveSureCount],
           ISNULL(a.[MissionCount], 0) AS [MissionCount],
           ISNULL(a.[MaybeAbsentCount], 0) AS [MaybeAbsentCount],
           ISNULL(o.[OtApprovedMinutes], 0) AS [OtApprovedMinutes],
           ISNULL(o.[OtPendingMinutes], 0) AS [OtPendingMinutes],
           ISNULL(a.[PlannedMinutes], 0) AS [PlannedMinutes],
           ISNULL(a.[PlannedMinutesAtRisk], 0) AS [PlannedMinutesAtRisk]
    FROM @Dates dt
    LEFT JOIN (
        SELECT c.[WorkDate],
               SUM(c.[Scheduled]) AS [ScheduledCount],
               SUM(c.[Working]) AS [WorkingCount],
               SUM(c.[Sure]) AS [OnLeaveSureCount],
               SUM(CASE WHEN c.[Working] = 1 AND c.[HasMission] = 1 THEN 1 ELSE 0 END) AS [MissionCount],
               SUM(CASE WHEN c.[Working] = 1 AND c.[A] + c.[P] >= c.[R] THEN 1 ELSE 0 END) AS [MaybeAbsentCount],
               SUM(c.[Planned]) AS [PlannedMinutes],
               SUM(CASE WHEN c.[Planned] < c.[P] THEN c.[Planned] ELSE c.[P] END) AS [PlannedMinutesAtRisk]
        FROM (
            SELECT s.[WorkDate], s.[R], s.[A], s.[P], s.[HasMission], s.[Scheduled],
                   CASE WHEN s.[Scheduled] = 1 AND s.[A] >= s.[R] THEN 1 ELSE 0 END AS [Sure],
                   CASE WHEN s.[Scheduled] = 1 AND s.[A] < s.[R] THEN 1 ELSE 0 END AS [Working],
                   CASE WHEN s.[Scheduled] = 1 THEN s.[R] - s.[A] ELSE 0 END AS [Planned]
            FROM (
                SELECT d.[WorkDate], d.[RequiredMinutes] AS [R], d.[PendingLeaveMinutes] AS [P], CAST(d.[HasMission] AS INT) AS [HasMission],
                       CASE WHEN d.[ApprovedLeaveMinutes] < d.[RequiredMinutes] THEN d.[ApprovedLeaveMinutes] ELSE d.[RequiredMinutes] END AS [A],
                       CASE WHEN d.[RequiredMinutes] > 0 AND d.[IsHoliday] = 0 THEN 1 ELSE 0 END AS [Scheduled]
                FROM #day d
            ) s
        ) c
        GROUP BY c.[WorkDate]
    ) a ON a.[WorkDate] = dt.[WorkDate]
    -- OT: số phút đăng ký của đơn Approved / Submitted của mọi nhân viên trong tập lọc.
    LEFT JOIN (
        SELECT r.[WorkDate],
               SUM(CASE WHEN r.[Status] = N'Approved' THEN m.[Minutes] ELSE 0 END) AS [OtApprovedMinutes],
               SUM(CASE WHEN r.[Status] = N'Submitted' THEN m.[Minutes] ELSE 0 END) AS [OtPendingMinutes]
        FROM #emp e
        JOIN [dbo].[Ta_OtRequests] r ON r.[EmployeeId] = e.[EmployeeId]
        CROSS APPLY (SELECT CASE WHEN r.[Mode] = N'TimeRange' THEN DATEDIFF(MINUTE, r.[StartAt], r.[EndAt])
                                 ELSE CAST(ROUND((ISNULL(r.[BeforeNonOtHours], 0) + ISNULL(r.[CenterNonOtHours], 0) + ISNULL(r.[AfterNonOtHours], 0)) * 60, 0) AS INT)
                            END AS [Minutes]) m
        WHERE r.[Status] IN (N'Submitted', N'Approved')
          AND r.[WorkDate] BETWEEN @FromDate AND @ToDate
        GROUP BY r.[WorkDate]
    ) o ON o.[WorkDate] = dt.[WorkDate]
    ORDER BY dt.[WorkDate];

    -- RS3: số người theo mã ca, ngày đang có hợp đồng, mọi loại ngày.
    SELECT d.[WorkDate], d.[ShiftCode], COUNT(1) AS [Count]
    FROM #day d
    WHERE d.[IsEmployed] = 1 AND d.[ShiftCode] IS NOT NULL
    GROUP BY d.[WorkDate], d.[ShiftCode]
    ORDER BY d.[WorkDate], d.[ShiftCode];
END;
GO

PRINT '--- Migration 20261206_0183 completed ---';
GO
