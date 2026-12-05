-- =========================================================================
-- MIGRATION: 20261206_0181_TaRosterRequiredMinutes.sql
-- Module: TA — Chấm công & Nghỉ phép (roster tổng hợp, Task 1: giờ chuẩn và phút nghỉ theo ca hiện tại)
-- Thiết kế: docs/superpowers/specs/2026-12-06-ta-roster-overlay-design.md §6.1 (mục 1); kế hoạch R1, R3.
-- Mô tả:
--   fn_Ta_RosterDayMinutes       một dòng / ngày của fn_Ta_ResolveSchedule: cờ ngày như #Day của bộ tính công (0177 Context)
--                                và RequiredMinutes = tổng phút các khung IsWorking = 1 AND IsRequired = 1 AND OtIndex = 0 của ca
--                                khi ngày đang có hợp đồng và bắt buộc đi làm (kể cả ngày lễ), ngược lại 0 (R1: ngoài hợp đồng
--                                bộ tính công không tạo khung nào → 0).
--   fn_Ta_RosterLeaveDayMinutes  một dòng / (đơn nghỉ Submitted | Approved, ngày công) trong khoảng: khoảng nghỉ tính lại theo ca
--                                HIỆN TẠI đúng bước 3 của pha nghỉ (0143 / 0177 Calc_Leave): Day = khung bắt buộc đầu → cuối;
--                                HalfDay = khối thứ nhất / thứ hai khi ca có đúng hai khối, không thì chia ở (tổng + 1) / 2;
--                                Hour = giờ đã lưu. Minutes = phần giao với các khung bắt buộc không OT. Không đọc
--                                Ta_LeaveRequestIntervals.Minutes. Nhiều khoảng cùng ngày của một đơn: cộng phút, bắt đầu sớm nhất,
--                                kết thúc muộn nhất. Ngày không thể vắng (ngoài hợp đồng, không bắt buộc, lễ): vẫn trả dòng,
--                                Minutes = 0, StartAt / EndAt = NULL (R3).
--   sp_Ta_Schedule_Roster_GetPaged phát lại (tham số và thân của 0180 nguyên văn), thêm khoá requiredMinutes vào mỗi ngày của DaysJson.
-- Phụ thuộc: 20261206_0180 (thân roster), 20261205_0101 (fn_Ta_ResolveSchedule), 0143 / 0177 (quy tắc pha nghỉ).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL. Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

-- =========================================================================
-- Giờ chuẩn theo ngày (định nghĩa RequiredMinutes của bộ tính công)
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_RosterDayMinutes]
(
    @EmployeeId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
)
RETURNS TABLE
AS
RETURN
    SELECT r.[WorkDate], r.[ShiftId], r.[ShiftCode], f.[IsEmployed], f.[IsHoliday], f.[IsRequiredDay],
           CAST(CASE WHEN f.[IsEmployed] = 1 AND f.[IsRequiredDay] = 1 THEN ISNULL(m.[Minutes], 0) ELSE 0 END AS INT) AS [RequiredMinutes]
    FROM [dbo].[fn_Ta_ResolveSchedule](@EmployeeId, @FromDate, @ToDate) r
    CROSS APPLY (SELECT
            -- Đang làm việc: ngày thuộc hợp đồng, hoặc nhân viên chưa có dòng hợp đồng nào (như #Day.IsEmployed).
            CAST(CASE WHEN r.[HasEmployment] = 1
                        OR NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x WHERE x.[EmployeeId] = @EmployeeId)
                      THEN 1 ELSE 0 END AS BIT) AS [IsEmployed],
            CAST(CASE WHEN r.[DayType] = N'Holiday' THEN 1 ELSE 0 END AS BIT) AS [IsHoliday],
            CAST(CASE WHEN r.[ShiftId] IS NOT NULL AND r.[RequiredOneShift] = 1 THEN 1 ELSE 0 END AS BIT) AS [IsRequiredDay]) f
    OUTER APPLY (SELECT SUM(p.[EndOffsetMinutes] - p.[StartOffsetMinutes]) AS [Minutes]
                 FROM [dbo].[Ta_ShiftPeriods] p
                 WHERE p.[ShiftId] = r.[ShiftId] AND p.[IsWorking] = 1 AND p.[IsRequired] = 1 AND p.[OtIndex] = 0) m;
GO

-- =========================================================================
-- Phút nghỉ theo (đơn, ngày) tính lại trên ca hiện tại (pha nghỉ của bộ tính công, bước 3)
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_RosterLeaveDayMinutes]
(
    @EmployeeId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
)
RETURNS TABLE
AS
RETURN
    SELECT x.[LeaveRequestId], x.[WorkDate], x.[Status], MIN(x.[Unit]) AS [Unit],
           CASE WHEN MIN(x.[HalfDaySession]) = MAX(x.[HalfDaySession]) THEN MIN(x.[HalfDaySession]) END AS [HalfDaySession],
           MIN(x.[LStart]) AS [StartAt], MAX(x.[LEnd]) AS [EndAt],
           CAST(ISNULL(SUM(x.[Minutes]), 0) AS INT) AS [Minutes]
    FROM (
        SELECT r.[Id] AS [LeaveRequestId], i.[WorkDate], r.[Status], i.[Unit], i.[HalfDaySession],
               -- Chỉ ngày có thể vắng mới có khoảng nghỉ (A23); khoảng rỗng / ngược cũng bị bỏ như bộ tính công.
               CASE WHEN ok.[Valid] = 1 THEN v.[LStart] END AS [LStart],
               CASE WHEN ok.[Valid] = 1 THEN v.[LEnd] END AS [LEnd],
               CASE WHEN ok.[Valid] = 1 THEN ov.[Minutes] ELSE 0 END AS [Minutes]
        FROM [dbo].[Ta_LeaveRequests] r
        JOIN [dbo].[Ta_LeaveRequestIntervals] i ON i.[LeaveRequestId] = r.[Id]
        JOIN [dbo].[fn_Ta_RosterDayMinutes](@EmployeeId, @FromDate, @ToDate) d ON d.[WorkDate] = i.[WorkDate]
        CROSS APPLY (SELECT CAST(d.[WorkDate] AS DATETIME2(0)) AS [Base],
                            CASE WHEN d.[IsEmployed] = 1 AND d.[IsRequiredDay] = 1 AND d.[IsHoliday] = 0 THEN 1 ELSE 0 END AS [CanBeAbsent]) c
        -- Đầu / cuối giờ bắt buộc không OT của ca (như #DayBound.ReqStart / ReqEnd).
        OUTER APPLY (SELECT MIN(p.[StartOffsetMinutes]) AS [ReqStart], MAX(p.[EndOffsetMinutes]) AS [ReqEnd]
                     FROM [dbo].[Ta_ShiftPeriods] p
                     WHERE p.[ShiftId] = d.[ShiftId] AND p.[IsWorking] = 1 AND p.[IsRequired] = 1 AND p.[OtIndex] = 0) db
        -- Nửa ngày: khung bắt buộc không OT có phút > 0, xếp theo giờ bắt đầu; khối = chuỗi khung liền nhau;
        -- mốc chia đôi ở HalfMinutes = (tổng + 1) / 2 trong khung mà phút cộng dồn vượt mốc.
        OUTER APPLY (SELECT MAX(b.[BlockNo]) AS [Blocks], MIN(b.[S]) AS [HStart], MAX(b.[E]) AS [HEnd],
                            MIN(CASE WHEN b.[BlockNo] = 1 THEN b.[S] END) AS [B1Start], MAX(CASE WHEN b.[BlockNo] = 1 THEN b.[E] END) AS [B1End],
                            MIN(CASE WHEN b.[BlockNo] = 2 THEN b.[S] END) AS [B2Start], MAX(CASE WHEN b.[BlockNo] = 2 THEN b.[E] END) AS [B2End],
                            MIN(CASE WHEN b.[Before] < b.[Half] AND b.[Before] + b.[Mins] >= b.[Half] THEN b.[S] + b.[Half] - b.[Before] END) AS [Boundary]
                     FROM (SELECT q.[S], q.[E], q.[Mins], q.[Before], (q.[Total] + 1) / 2 AS [Half],
                                  SUM(q.[IsBlockStart]) OVER (ORDER BY q.[S], q.[Seq] ROWS UNBOUNDED PRECEDING) AS [BlockNo]
                           FROM (SELECT p.[Seq], p.[StartOffsetMinutes] AS [S], p.[EndOffsetMinutes] AS [E],
                                        p.[EndOffsetMinutes] - p.[StartOffsetMinutes] AS [Mins],
                                        CASE WHEN LAG(p.[EndOffsetMinutes]) OVER (ORDER BY p.[StartOffsetMinutes], p.[Seq]) = p.[StartOffsetMinutes]
                                             THEN 0 ELSE 1 END AS [IsBlockStart],
                                        SUM(p.[EndOffsetMinutes] - p.[StartOffsetMinutes]) OVER (ORDER BY p.[StartOffsetMinutes], p.[Seq] ROWS UNBOUNDED PRECEDING)
                                            - (p.[EndOffsetMinutes] - p.[StartOffsetMinutes]) AS [Before],
                                        SUM(p.[EndOffsetMinutes] - p.[StartOffsetMinutes]) OVER () AS [Total]
                                 FROM [dbo].[Ta_ShiftPeriods] p
                                 WHERE i.[Unit] = N'HalfDay' AND p.[ShiftId] = d.[ShiftId]
                                   AND p.[IsWorking] = 1 AND p.[IsRequired] = 1 AND p.[OtIndex] = 0
                                   AND p.[EndOffsetMinutes] > p.[StartOffsetMinutes]) q) b) h
        -- Khoảng nghỉ theo đơn vị (A10): Day, HalfDay tính lại từ ca của ngày; Hour giữ giờ đã lưu.
        CROSS APPLY (SELECT
                CASE WHEN i.[Unit] = N'Hour' THEN i.[StartAt]
                     WHEN i.[Unit] = N'Day' THEN DATEADD(MINUTE, db.[ReqStart], c.[Base])
                     WHEN h.[Blocks] = 2 THEN DATEADD(MINUTE, CASE WHEN i.[HalfDaySession] = N'AM' THEN h.[B1Start] ELSE h.[B2Start] END, c.[Base])
                     WHEN i.[HalfDaySession] = N'AM' THEN DATEADD(MINUTE, h.[HStart], c.[Base])
                     ELSE DATEADD(MINUTE, h.[Boundary], c.[Base]) END AS [LStart],
                CASE WHEN i.[Unit] = N'Hour' THEN i.[EndAt]
                     WHEN i.[Unit] = N'Day' THEN DATEADD(MINUTE, db.[ReqEnd], c.[Base])
                     WHEN h.[Blocks] = 2 THEN DATEADD(MINUTE, CASE WHEN i.[HalfDaySession] = N'AM' THEN h.[B1End] ELSE h.[B2End] END, c.[Base])
                     WHEN i.[HalfDaySession] = N'AM' THEN DATEADD(MINUTE, h.[Boundary], c.[Base])
                     ELSE DATEADD(MINUTE, h.[HEnd], c.[Base]) END AS [LEnd]) v
        CROSS APPLY (SELECT CASE WHEN c.[CanBeAbsent] = 1 AND v.[LStart] IS NOT NULL AND v.[LEnd] > v.[LStart] THEN 1 ELSE 0 END AS [Valid]) ok
        -- Phút nghỉ = phần giao với các khung bắt buộc không OT của ca.
        OUTER APPLY (SELECT SUM(o.[Overlap]) AS [Minutes]
                     FROM [dbo].[Ta_ShiftPeriods] p
                     CROSS APPLY (SELECT DATEADD(MINUTE, p.[StartOffsetMinutes], c.[Base]) AS [PStart],
                                         DATEADD(MINUTE, p.[EndOffsetMinutes], c.[Base]) AS [PEnd]) t
                     CROSS APPLY (SELECT DATEDIFF(MINUTE,
                                         CASE WHEN v.[LStart] > t.[PStart] THEN v.[LStart] ELSE t.[PStart] END,
                                         CASE WHEN v.[LEnd] < t.[PEnd] THEN v.[LEnd] ELSE t.[PEnd] END) AS [Overlap]) o
                     WHERE p.[ShiftId] = d.[ShiftId] AND p.[IsWorking] = 1 AND p.[IsRequired] = 1 AND p.[OtIndex] = 0
                       AND t.[PStart] < v.[LEnd] AND t.[PEnd] > v.[LStart]) ov
        WHERE r.[EmployeeId] = @EmployeeId
          AND r.[Status] IN (N'Submitted', N'Approved')
          AND r.[FromDate] <= @ToDate AND r.[ToDate] >= @FromDate
          AND i.[WorkDate] BETWEEN r.[FromDate] AND r.[ToDate]
    ) x
    GROUP BY x.[LeaveRequestId], x.[WorkDate], x.[Status];
GO

-- =========================================================================
-- Bảng phân ca: thân 0180 nguyên văn + requiredMinutes mỗi ngày
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Schedule_Roster_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @BranchId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,
    @SearchTerm NVARCHAR(100) = NULL,
    @FromDate DATE,
    @ToDate DATE,
    @SortBy NVARCHAR(50) = NULL,
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT = 0 OUTPUT,
    @EmployeeIds NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @FromDate IS NULL OR @ToDate IS NULL OR @ToDate < @FromDate OR DATEDIFF(DAY, @FromDate, @ToDate) > 30
        RETURN;
    -- Danh sách nhân viên có truyền nhưng không phải JSON: không đoán, không trả gì.
    IF @EmployeeIds IS NOT NULL AND ISJSON(@EmployeeIds) = 0
        RETURN;
    IF @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;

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

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           wa.[OrgUnitId], COALESCE(ou.[Name], wa.[DepartmentName], e.[Department]) AS [OrgUnitName],
           COALESCE(wa.[BranchId], e.[BranchId]) AS [BranchId], br.[Name] AS [BranchName],
           COALESCE(wa.[PositionTitle], e.[JobTitle]) AS [JobTitle]
    INTO #emp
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

    SELECT @TotalCount = COUNT(1) FROM #emp;

    SELECT p.[EmployeeId], p.[EmployeeCode], p.[EmployeeName], p.[LegalEntityId], p.[LegalEntityName],
           p.[OrgUnitId], p.[OrgUnitName], p.[BranchId], p.[BranchName], p.[JobTitle],
           (SELECT r.[WorkDate] AS [workDate], r.[IsoDayOfWeek] AS [isoDayOfWeek], r.[HasEmployment] AS [hasEmployment],
                   r.[Source] AS [source], r.[OverrideId] AS [overrideId], r.[OverrideSource] AS [overrideSource], r.[OverrideReason] AS [overrideReason],
                   r.[AssignmentScopeType] AS [assignmentScopeType],
                   r.[WeeklyPatternCode] AS [weeklyPatternCode], r.[WeeklyPatternName] AS [weeklyPatternName],
                   r.[DailyPatternId] AS [dailyPatternId], r.[DailyPatternCode] AS [dailyPatternCode], r.[DailyPatternName] AS [dailyPatternName],
                   r.[RequiredOneShift] AS [requiredOneShift],
                   r.[ShiftId] AS [shiftId], r.[ShiftCode] AS [shiftCode], r.[ShiftName] AS [shiftName], r.[ShiftCardCount] AS [shiftCardCount],
                   r.[StartOffsetMinutes] AS [startOffsetMinutes], r.[EndOffsetMinutes] AS [endOffsetMinutes],
                   r.[HolidayName] AS [holidayName], r.[IsCompensatoryWorkingDay] AS [isCompensatoryWorkingDay], r.[DayType] AS [dayType],
                   ISNULL(m.[RequiredMinutes], 0) AS [requiredMinutes]
            FROM [dbo].[fn_Ta_ResolveSchedule](p.[EmployeeId], @FromDate, @ToDate) r
            LEFT JOIN [dbo].[fn_Ta_RosterDayMinutes](p.[EmployeeId], @FromDate, @ToDate) m ON m.[WorkDate] = r.[WorkDate]
            ORDER BY r.[WorkDate]
            FOR JSON PATH, INCLUDE_NULL_VALUES) AS [DaysJson]
    FROM (
        SELECT * FROM #emp
        ORDER BY
            CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
            CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
            CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
            CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
            CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN [OrgUnitName] END DESC,
            [OrgUnitName], [EmployeeCode], [EmployeeId]
        OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY
    ) p
    ORDER BY
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN p.[EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN p.[EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN p.[EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN p.[EmployeeName] END DESC,
        CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN p.[OrgUnitName] END DESC,
        p.[OrgUnitName], p.[EmployeeCode], p.[EmployeeId];
END;
GO

PRINT '--- Migration 20261206_0181 completed ---';
GO
