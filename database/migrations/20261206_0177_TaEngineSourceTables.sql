-- =========================================================================
-- MIGRATION: 20261206_0177_TaEngineSourceTables.sql
-- Module: TA — Chấm công & Nghỉ phép (ticket S1 "engine: bảng nguồn, không đổi hành vi")
-- Thiết kế: docs/superpowers/specs/2026-12-05-ta-shift-copy-simulation-design.md §6.1
--
-- Tách mỗi phase LẤY VÀO thành hai thủ tục:
--   sp_Ta_Timecard_Src_<Phase>   chỉ đọc dữ liệu nhân viên thật → bảng tạm NGUỒN (chỉ điều phối tính công thật gọi)
--   sp_Ta_Timecard_Calc_<Phase>  phần biến đổi: chỉ đọc bảng nguồn + bảng tạm + cấu hình (Ta_Shifts, Ta_LeaveTypes,
--                                Ta_LogRules, Ta_LateEarlyRules, Ta_OtScaleLines, Ta_LegalEntitySettings)
-- Thủ tục giả lập (ticket sau) điền bảng nguồn từ đầu vào người dùng và gọi đúng các phase Calc này.
--
--   Phase          Thủ tục nguồn                       Bảng nguồn      Thay cho phần đọc thật cũ
--   01 Context     sp_Ta_Timecard_Src_Context           #Emp, #DaySrc   Hrm_Employees / Hrm_Employments, fn_Ta_ResolveSchedule,
--                                                                       Ta_DailyOverrides, Ta_TimecardPeriods, Ta_EmployeeTimeProfiles
--   03 Allowance   sp_Ta_Timecard_Src_Allowance         #LateEarlySrc   Ta_LateEarlyRequests
--   04 Leave       sp_Ta_Timecard_Src_Leave             #LeaveSrc       Ta_LeaveRequests + Ta_LeaveRequestIntervals
--   05 Mission     sp_Ta_Timecard_Src_Mission           #MissionSrc     Ta_MissionRequests + Ta_MissionRequestIntervals
--   06 Logs        sp_Ta_Timecard_Src_Logs              #LogSrc         Ta_AttendanceLogs
--   07 OtIntervals sp_Ta_Timecard_Src_OtIntervals       #OtSrc          Ta_OtRequests
--
-- Phát hành lại (CREATE OR ALTER): thủ tục điều phối sp_Ta_Timecard_Calculate (thân của 0108 + tạo 6 bảng nguồn + gọi
-- Src_X ngay trước Calc_X; tham số và result set không đổi) và 6 phase lấy vào (thân trước: Context 0127, Allowance 0168,
-- Leave 0143, Mission 0155, Logs 0127, OtIntervals 0157). Phần biến đổi giữ nguyên từng câu; chỉ đổi nguồn đọc.
-- Các phase tính (Periods, Timeline, Night, PeriodCalc, LateEarly, OtBuckets, HolidayCard, CardCount, Rounding, Finalize)
-- không đổi.
--
-- #DaySrc có thêm ba cột ngoài danh sách của bản kế hoạch: OverrideLogRuleId / OverrideLateEarlyRuleId /
-- OverrideGeneralRuleId — quy tắc thay thế của đổi ca theo ngày (Ta_DailyOverrides). Context cần chúng để tính
-- #Day.LogRuleId / LateEarlyRuleId / GeneralRuleId như cũ; giả lập để NULL.
-- #Day.IsEmployed suy ra từ #DaySrc: = (IsBeforeJoined = 0 AND IsAfterStopped = 0) — tương đương công thức cũ
-- (HasEmployment = 1 OR chưa có dòng hợp đồng nào), vì khi đã có dòng hợp đồng mà ngày không thuộc hợp đồng nào thì đúng
-- một trong hai cờ bật.
--
-- Phụ thuộc: 0108 (bảng tạm, phase tính), 0127, 0143, 0155, 0157, 0168 (thân phase lấy vào trước đây).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Chỉ đọc: không transaction, không NOLOCK, không SQL động,
--         không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261206_0177: TA engine — source tables ---';
GO

-- =========================================================================
-- 01 Context — nguồn: nhân viên (#Emp) và từng ngày đã resolve (#DaySrc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Src_Context]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#EmpInput') IS NULL OR OBJECT_ID(N'tempdb..#Emp') IS NULL OR OBJECT_ID(N'tempdb..#DaySrc') IS NULL RETURN;

    IF EXISTS (SELECT 1 FROM #EmpInput)
        -- Danh sách chỉ định: nhân viên chưa xoá. Thuộc pháp nhân nào quyết định theo từng ngày ở #DaySrc.
        INSERT #Emp ([EmployeeId], [FirstStart], [LastEnd], [HasEmploymentRows])
        SELECT e.[Id], x.[FirstStart], x.[LastEnd], CASE WHEN x.[FirstStart] IS NULL THEN 0 ELSE 1 END
        FROM #EmpInput i
        JOIN [dbo].[Hrm_Employees] e ON e.[Id] = i.[EmployeeId] AND e.[IsDeleted] = 0
        OUTER APPLY (SELECT MIN(m.[StartDate]) AS [FirstStart], MAX(ISNULL(m.[EndDate], '99991231')) AS [LastEnd]
                     FROM [dbo].[Hrm_Employments] m WHERE m.[EmployeeId] = e.[Id]) x;
    ELSE
        -- Danh sách rỗng = mọi nhân viên của pháp nhân, cùng điều kiện với bảng phân ca (sp_Ta_Schedule_Roster_GetPaged):
        -- có hợp đồng giao với khoảng tính, hoặc chưa có dòng hợp đồng nào và chưa nghỉ việc.
        INSERT #Emp ([EmployeeId], [FirstStart], [LastEnd], [HasEmploymentRows])
        SELECT e.[Id], x.[FirstStart], x.[LastEnd], CASE WHEN x.[FirstStart] IS NULL THEN 0 ELSE 1 END
        FROM [dbo].[Hrm_Employees] e
        OUTER APPLY (SELECT MIN(m.[StartDate]) AS [FirstStart], MAX(ISNULL(m.[EndDate], '99991231')) AS [LastEnd]
                     FROM [dbo].[Hrm_Employments] m WHERE m.[EmployeeId] = e.[Id]) x
        WHERE e.[IsDeleted] = 0
          AND (EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] m
                       WHERE m.[EmployeeId] = e.[Id] AND m.[LegalEntityId] = @LegalEntityId
                         AND m.[StartDate] <= @ToDate AND (m.[EndDate] IS NULL OR m.[EndDate] >= @FromDate))
               OR (x.[FirstStart] IS NULL AND e.[LegalEntityId] = @LegalEntityId AND e.[Status] <> N'Resigned'));

    INSERT #DaySrc ([EmployeeId], [WorkDate], [LegalEntityId], [BranchId], [OrgUnitId], [PeriodId], [PeriodStatus], [ScheduleSource],
                    [DailyPatternId], [ShiftId], [ResolvedDayType], [HolidayName], [RequiredOneShift], [HasEmployment],
                    [IsBeforeJoined], [IsAfterStopped], [OverrideLogRuleId], [OverrideLateEarlyRuleId], [OverrideGeneralRuleId], [ProfileIsExempt])
    SELECT e.[EmployeeId], r.[WorkDate], r.[LegalEntityId], r.[BranchId], r.[OrgUnitId], per.[Id], per.[Status], r.[Source],
           r.[DailyPatternId], r.[ShiftId], r.[DayType], r.[HolidayName], r.[RequiredOneShift], r.[HasEmployment],
           -- Có dòng hợp đồng nhưng ngày này không nằm trong hợp đồng nào: trước ngày vào làm / sau khi nghỉ (hoặc khoảng hở).
           CAST(CASE WHEN r.[HasEmployment] = 0 AND e.[HasEmploymentRows] = 1 AND r.[WorkDate] < e.[FirstStart] THEN 1 ELSE 0 END AS BIT),
           CAST(CASE WHEN r.[HasEmployment] = 0 AND e.[HasEmploymentRows] = 1 AND r.[WorkDate] >= e.[FirstStart] THEN 1 ELSE 0 END AS BIT),
           -- Đổi ca theo ngày có thể thay từng quy tắc của ca
           o.[LogRuleId], o.[LateEarlyRuleId], o.[GeneralRuleId],
           -- Miễn chấm công theo hồ sơ (A15): mỗi nhân viên một dòng, không có ngày hiệu lực → áp cho mọi ngày trong khoảng tính.
           CAST(CASE WHEN EXISTS (SELECT 1 FROM [dbo].[Ta_EmployeeTimeProfiles] tp
                                  WHERE tp.[EmployeeId] = e.[EmployeeId] AND tp.[IsAttendanceExempt] = 1) THEN 1 ELSE 0 END AS BIT)
    FROM #Emp e
    CROSS APPLY [dbo].[fn_Ta_ResolveSchedule](e.[EmployeeId], @FromDate, @ToDate) r
    LEFT JOIN [dbo].[Ta_DailyOverrides] o ON o.[Id] = r.[OverrideId]
    OUTER APPLY (SELECT TOP (1) p.[Id], p.[Status]
                 FROM [dbo].[Ta_TimecardPeriods] p
                 WHERE p.[LegalEntityId] = r.[LegalEntityId] AND r.[WorkDate] BETWEEN p.[FromDate] AND p.[ToDate]
                 ORDER BY p.[FromDate] DESC, p.[Id]) per
    WHERE r.[LegalEntityId] = @LegalEntityId;   -- chỉ những ngày nhân viên thuộc pháp nhân đang tính
END;
GO

-- =========================================================================
-- 01 Context — biến đổi: #DaySrc + ca → #Day (cờ ngày, quy tắc, miễn chấm công)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Context]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#DaySrc') IS NULL OR OBJECT_ID(N'tempdb..#Day') IS NULL RETURN;

    -- Miễn chấm công (thiết kế engine A15 — TBD, đang áp mặc định): ca của ngày HOẶC hồ sơ chấm công của nhân viên
    -- (#DaySrc.ProfileIsExempt) bật IsAttendanceExempt.
    INSERT #Day ([EmployeeId], [WorkDate], [LegalEntityId], [BranchId], [OrgUnitId], [PeriodId], [PeriodStatus], [ScheduleSource],
                 [DailyPatternId], [ShiftId], [ShiftName], [ResolvedDayType], [DayType], [HolidayName], [RequiredOneShift], [HasEmployment],
                 [ShiftCardCountShift], [TheoryNonOtMinutes], [LogRuleId], [LateEarlyRuleId], [GeneralRuleId], [OtScaleSetId],
                 [IsBeforeJoined], [IsAfterStopped], [IsEmployed], [IsHoliday], [IsRequiredDay], [CanBeAbsent], [HasPeriods], [OtDayType], [ContextStatus],
                 [IsExempt])
    SELECT r.[EmployeeId], r.[WorkDate], r.[LegalEntityId], r.[BranchId], r.[OrgUnitId], r.[PeriodId], r.[PeriodStatus], r.[ScheduleSource],
           r.[DailyPatternId], r.[ShiftId], s.[Name], r.[ResolvedDayType],
           ISNULL(r.[ResolvedDayType], N'Workday'),    -- không có lịch → cột lưu NOT NULL dùng 'Workday' (A14)
           r.[HolidayName], r.[RequiredOneShift], r.[HasEmployment],
           ISNULL(s.[ShiftCardCount], 0), ISNULL(s.[TheoryNonOtMinutes], 0),
           -- Đổi ca theo ngày có thể thay từng quy tắc của ca
           COALESCE(r.[OverrideLogRuleId], s.[LogRuleId]), COALESCE(r.[OverrideLateEarlyRuleId], s.[LateEarlyRuleId]),
           COALESCE(r.[OverrideGeneralRuleId], s.[GeneralRuleId]),
           s.[OtScaleSetId],
           r.[IsBeforeJoined], r.[IsAfterStopped], f.[IsEmployed], f.[IsHoliday], f.[IsRequiredDay],
           CAST(CASE WHEN f.[IsEmployed] = 1 AND f.[IsRequiredDay] = 1 AND f.[IsHoliday] = 0 THEN 1 ELSE 0 END AS BIT),
           CAST(CASE WHEN f.[IsEmployed] = 1 AND r.[ShiftId] IS NOT NULL THEN 1 ELSE 0 END AS BIT),
           CASE WHEN f.[IsHoliday] = 1 THEN N'Holiday' WHEN f.[IsRequiredDay] = 0 THEN N'Weekend' ELSE N'Workday' END,
           CASE WHEN r.[IsBeforeJoined] = 1 THEN N'BeforeJoinedDate'
                WHEN r.[IsAfterStopped] = 1 THEN N'AfterStoppedDate'
                WHEN r.[ScheduleSource] = N'None' OR r.[DailyPatternId] IS NULL THEN N'NoSchedule' END,
           CAST(CASE WHEN s.[IsAttendanceExempt] = 1 OR r.[ProfileIsExempt] = 1 THEN 1 ELSE 0 END AS BIT)
    FROM #DaySrc r
    LEFT JOIN [dbo].[Ta_Shifts] s ON s.[Id] = r.[ShiftId]
    CROSS APPLY (SELECT
            -- Đang làm việc = không trước ngày vào làm và không sau khi nghỉ. Nhân viên chưa có dòng hợp đồng nào được coi là
            -- đang làm việc, như bảng phân ca (A18): khi đó cả hai cờ đều 0.
            CAST(CASE WHEN r.[IsBeforeJoined] = 0 AND r.[IsAfterStopped] = 0 THEN 1 ELSE 0 END AS BIT) AS [IsEmployed],
            CAST(CASE WHEN r.[ResolvedDayType] = N'Holiday' THEN 1 ELSE 0 END AS BIT) AS [IsHoliday],
            CAST(CASE WHEN r.[ShiftId] IS NOT NULL AND r.[RequiredOneShift] = 1 THEN 1 ELSE 0 END AS BIT) AS [IsRequiredDay]) f
    WHERE r.[LegalEntityId] = @LegalEntityId;
END;
GO

-- =========================================================================
-- 03 Allowance — nguồn: phút trễ / sớm của đơn vào trễ / ra sớm ĐÃ DUYỆT theo ngày (#LateEarlySrc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Src_Allowance]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#LateEarlySrc') IS NULL RETURN;

    -- D4: đơn ĐÃ DUYỆT của nhân viên phủ ngày này (cả hai đầu khoảng ngày); nhiều đơn cộng dồn. Chỉ ngày có ca.
    INSERT #LateEarlySrc ([EmployeeId], [WorkDate], [LateInMinutes], [EarlyOutMinutes])
    SELECT d.[EmployeeId], d.[WorkDate], SUM(q.[LateInMinutes]), SUM(q.[EarlyOutMinutes])
    FROM #Day d
    JOIN [dbo].[Ta_LateEarlyRequests] q ON q.[EmployeeId] = d.[EmployeeId]
                                        AND q.[Status] = N'Approved'
                                        AND q.[FromDate] <= d.[WorkDate]
                                        AND q.[ToDate] >= d.[WorkDate]
    WHERE d.[HasPeriods] = 1
    GROUP BY d.[EmployeeId], d.[WorkDate];
END;
GO

-- =========================================================================
-- 03 Allowance — ngưỡng miễn trễ / sớm của ngày (#Allow) = quy tắc + phút của đơn (#LateEarlySrc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Allowance]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Allow') IS NULL OR OBJECT_ID(N'tempdb..#LateEarlySrc') IS NULL RETURN;

    -- Quy tắc trễ-sớm của ngày = của đổi ca theo ngày nếu có, không thì của ca (#Day.LateEarlyRuleId).
    -- Ngày không có quy tắc và không có đơn → không có dòng #Allow = không miễn phút nào, trừ một lần theo ngày (A31).
    INSERT #Allow ([EmployeeId], [WorkDate], [AllowLate], [AllowEarly], [BasedOnShiftEndPoints], [ApplyOnHoliday])
    SELECT d.[EmployeeId], d.[WorkDate],
           ISNULL(r.[AllowLateInMinutes], 0) + ISNULL(q.[LateIn], 0),
           ISNULL(r.[AllowEarlyOutMinutes], 0) + ISNULL(q.[EarlyOut], 0),
           ISNULL(r.[BasedOnShiftEndPoints], 1),
           ISNULL(r.[ApplyOnHoliday], 0)
    FROM #Day d
    LEFT JOIN [dbo].[Ta_LateEarlyRules] r ON r.[Id] = d.[LateEarlyRuleId]
    -- D4: phút trễ / sớm của đơn đã duyệt phủ ngày này (bảng nguồn).
    OUTER APPLY (SELECT SUM(q.[LateInMinutes]) AS [LateIn], SUM(q.[EarlyOutMinutes]) AS [EarlyOut]
                 FROM #LateEarlySrc q
                 WHERE q.[EmployeeId] = d.[EmployeeId]
                   AND q.[WorkDate] = d.[WorkDate]) q
    WHERE d.[HasPeriods] = 1
      AND (r.[Id] IS NOT NULL OR q.[LateIn] IS NOT NULL);
END;
GO

-- =========================================================================
-- 04 Leave — nguồn: dòng khoảng nghỉ của đơn ĐÃ DUYỆT trên các ngày đang tính (#LeaveSrc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Src_Leave]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#LeaveSrc') IS NULL RETURN;

    -- Mọi ngày của #Day, kể cả ngày sẽ bị bỏ qua (để ghi chú).
    INSERT #LeaveSrc ([EmployeeId], [WorkDate], [LeaveRequestId], [LeaveTypeId], [Unit], [HalfDaySession], [StartAt], [EndAt])
    SELECT r.[EmployeeId], i.[WorkDate], r.[Id], r.[LeaveTypeId], i.[Unit], i.[HalfDaySession], i.[StartAt], i.[EndAt]
    FROM #Day d
    JOIN [dbo].[Ta_LeaveRequests] r ON r.[EmployeeId] = d.[EmployeeId] AND r.[Status] = N'Approved'
                                    AND r.[FromDate] <= d.[WorkDate] AND r.[ToDate] >= d.[WorkDate]
    JOIN [dbo].[Ta_LeaveRequestIntervals] i ON i.[LeaveRequestId] = r.[Id] AND i.[WorkDate] = d.[WorkDate];
END;
GO

-- =========================================================================
-- 04 Leave — khoảng nghỉ đã duyệt (#LeaveInt)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Leave]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Period') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL
       OR OBJECT_ID(N'tempdb..#LeaveInt') IS NULL OR OBJECT_ID(N'tempdb..#DayNote') IS NULL OR OBJECT_ID(N'tempdb..#LeaveSrc') IS NULL RETURN;

    -- 1. Dòng khoảng nghỉ đã duyệt (bảng nguồn) trên các ngày đang tính, kèm loại trả lương của loại nghỉ.
    SELECT s.[EmployeeId], s.[WorkDate], s.[LeaveRequestId], s.[Unit], s.[HalfDaySession], t.[PayType], s.[StartAt], s.[EndAt],
           d.[CanBeAbsent], d.[IsHoliday]
    INTO #LvSrc
    FROM #Day d
    JOIN #LeaveSrc s ON s.[EmployeeId] = d.[EmployeeId] AND s.[WorkDate] = d.[WorkDate]
    JOIN [dbo].[Ta_LeaveTypes] t ON t.[Id] = s.[LeaveTypeId];

    IF NOT EXISTS (SELECT 1 FROM #LvSrc) RETURN;

    -- 2. Nửa ngày (thuật toán của engine cũ, notes 10 Phase 3): các period bắt buộc không OT có phút > 0, xếp theo giờ bắt đầu;
    --    một KHỐI làm việc = chuỗi period liền nhau (period trước kết thúc đúng lúc period sau bắt đầu).
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], p.[PStart], p.[PEnd], p.[PeriodMinutes],
           CASE WHEN LAG(p.[PEnd]) OVER (PARTITION BY p.[EmployeeId], p.[WorkDate] ORDER BY p.[PStart], p.[PeriodSeq]) = p.[PStart]
                THEN 0 ELSE 1 END AS [IsBlockStart],
           SUM(p.[PeriodMinutes]) OVER (PARTITION BY p.[EmployeeId], p.[WorkDate] ORDER BY p.[PStart], p.[PeriodSeq] ROWS UNBOUNDED PRECEDING)
               - p.[PeriodMinutes] AS [MinutesBefore]
    INTO #LvReq
    FROM #Period p
    WHERE p.[IsReqNonOt] = 1 AND p.[PeriodMinutes] > 0
      AND EXISTS (SELECT 1 FROM #LvSrc s WHERE s.[EmployeeId] = p.[EmployeeId] AND s.[WorkDate] = p.[WorkDate] AND s.[Unit] = N'HalfDay');

    SELECT q.[EmployeeId], q.[WorkDate], q.[PStart], q.[PEnd], q.[PeriodMinutes], q.[MinutesBefore],
           SUM(q.[IsBlockStart]) OVER (PARTITION BY q.[EmployeeId], q.[WorkDate] ORDER BY q.[PStart], q.[PeriodSeq] ROWS UNBOUNDED PRECEDING) AS [BlockNo]
    INTO #LvBlock
    FROM #LvReq q;

    -- Mỗi ngày: số khối, hai khối đầu, tổng phút bắt buộc và mốc chia đôi (HalfMinutes = (Tổng + 1) / 2, chia nguyên).
    SELECT b.[EmployeeId], b.[WorkDate], MAX(b.[BlockNo]) AS [Blocks], SUM(b.[PeriodMinutes]) AS [TotalMinutes],
           MIN(b.[PStart]) AS [ReqStart], MAX(b.[PEnd]) AS [ReqEnd],
           MIN(CASE WHEN b.[BlockNo] = 1 THEN b.[PStart] END) AS [B1Start], MAX(CASE WHEN b.[BlockNo] = 1 THEN b.[PEnd] END) AS [B1End],
           MIN(CASE WHEN b.[BlockNo] = 2 THEN b.[PStart] END) AS [B2Start], MAX(CASE WHEN b.[BlockNo] = 2 THEN b.[PEnd] END) AS [B2End],
           (SUM(b.[PeriodMinutes]) + 1) / 2 AS [HalfMinutes]
    INTO #LvHalf
    FROM #LvBlock b
    GROUP BY b.[EmployeeId], b.[WorkDate];

    -- 3. Khoảng nghỉ theo đơn vị (A10): Day, HalfDay tính lại từ ca của ngày; Hour giữ giờ đã lưu.
    SELECT s.[EmployeeId], s.[WorkDate], s.[LeaveRequestId], s.[Unit], s.[PayType], s.[CanBeAbsent], s.[IsHoliday], v.[LStart], v.[LEnd]
    INTO #LvCalc
    FROM #LvSrc s
    LEFT JOIN #DayBound db ON db.[EmployeeId] = s.[EmployeeId] AND db.[WorkDate] = s.[WorkDate]
    LEFT JOIN #LvHalf h ON h.[EmployeeId] = s.[EmployeeId] AND h.[WorkDate] = s.[WorkDate]
    -- Mốc chia đôi: trong period mà tổng phút cộng dồn vượt HalfMinutes.
    OUTER APPLY (SELECT TOP (1) DATEADD(MINUTE, h.[HalfMinutes] - q.[MinutesBefore], q.[PStart]) AS [Boundary]
                 FROM #LvBlock q
                 WHERE s.[Unit] = N'HalfDay' AND q.[EmployeeId] = s.[EmployeeId] AND q.[WorkDate] = s.[WorkDate]
                   AND q.[MinutesBefore] < h.[HalfMinutes] AND q.[MinutesBefore] + q.[PeriodMinutes] >= h.[HalfMinutes]
                 ORDER BY q.[PStart]) hb
    CROSS APPLY (SELECT
            CASE WHEN s.[Unit] = N'Hour' THEN s.[StartAt]
                 WHEN s.[Unit] = N'Day' THEN db.[ReqStart]
                 WHEN h.[Blocks] = 2 THEN CASE WHEN s.[HalfDaySession] = N'AM' THEN h.[B1Start] ELSE h.[B2Start] END
                 WHEN s.[HalfDaySession] = N'AM' THEN h.[ReqStart] ELSE hb.[Boundary] END AS [LStart],
            CASE WHEN s.[Unit] = N'Hour' THEN s.[EndAt]
                 WHEN s.[Unit] = N'Day' THEN db.[ReqEnd]
                 WHEN h.[Blocks] = 2 THEN CASE WHEN s.[HalfDaySession] = N'AM' THEN h.[B1End] ELSE h.[B2End] END
                 WHEN s.[HalfDaySession] = N'AM' THEN hb.[Boundary] ELSE h.[ReqEnd] END AS [LEnd]) v;

    -- 4. Chỉ ngày có thể vắng (đang có hợp đồng, bắt buộc đi làm, không phải lễ) mới nhận nghỉ (A23).
    INSERT #LeaveInt ([EmployeeId], [WorkDate], [LeaveRequestId], [Unit], [PayType], [LStart], [LEnd])
    SELECT c.[EmployeeId], c.[WorkDate], c.[LeaveRequestId], c.[Unit], c.[PayType], c.[LStart], c.[LEnd]
    FROM #LvCalc c
    WHERE c.[CanBeAbsent] = 1 AND c.[LStart] IS NOT NULL AND c.[LEnd] > c.[LStart];

    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT c.[EmployeeId], c.[WorkDate],
           CASE WHEN c.[CanBeAbsent] = 0 THEN N'LeaveIgnored_NoRequiredDay' ELSE N'LeaveIgnored_NoRequiredPeriod' END
    FROM #LvCalc c
    WHERE c.[CanBeAbsent] = 0 OR c.[LStart] IS NULL OR c.[LEnd] IS NULL OR c.[LEnd] <= c.[LStart];

    -- Hai loại nghỉ khác nhau cùng phủ một khoảng giờ bắt buộc: loại thắng theo A23 (Timeline), ở đây chỉ ghi chú.
    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT DISTINCT a.[EmployeeId], a.[WorkDate], N'OverlappingLeave'
    FROM #LeaveInt a
    JOIN #LeaveInt b ON b.[EmployeeId] = a.[EmployeeId] AND b.[WorkDate] = a.[WorkDate] AND b.[PayType] > a.[PayType]
                    AND b.[LStart] < a.[LEnd] AND a.[LStart] < b.[LEnd]
    CROSS APPLY (SELECT CASE WHEN a.[LStart] > b.[LStart] THEN a.[LStart] ELSE b.[LStart] END AS [OStart],
                        CASE WHEN a.[LEnd] < b.[LEnd] THEN a.[LEnd] ELSE b.[LEnd] END AS [OEnd]) o
    WHERE EXISTS (SELECT 1 FROM #Period p WHERE p.[EmployeeId] = a.[EmployeeId] AND p.[WorkDate] = a.[WorkDate]
                    AND p.[IsReqNonOt] = 1 AND p.[PStart] < o.[OEnd] AND p.[PEnd] > o.[OStart]);

    -- 5. Ngày lễ (có ca) mà nghỉ KHÔNG LƯƠNG / BHXH phủ trọn mọi period bắt buộc: chỉ ghi chú — HolidayCard quyết định dùng hay không.
    --    Phủ trọn ⇔ không có thời điểm nào chưa phủ; thời điểm đầu tiên chưa phủ của một khoảng hở luôn là đầu period hoặc
    --    cuối một khoảng nghỉ, nên chỉ cần thử các mốc đó.
    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT d.[EmployeeId], d.[WorkDate], N'HolidayCoveredByUnpaidLeave'
    FROM #Day d
    WHERE d.[IsHoliday] = 1
      AND EXISTS (SELECT 1 FROM #LvCalc x WHERE x.[EmployeeId] = d.[EmployeeId] AND x.[WorkDate] = d.[WorkDate]
                    AND x.[PayType] IN (N'Unpaid', N'SocialInsurance') AND x.[LEnd] > x.[LStart])
      AND EXISTS (SELECT 1 FROM #Period p WHERE p.[EmployeeId] = d.[EmployeeId] AND p.[WorkDate] = d.[WorkDate] AND p.[IsReqNonOt] = 1)
      AND NOT EXISTS (
            SELECT 1
            FROM #Period p
            CROSS APPLY (SELECT p.[PStart] AS [T]
                         UNION
                         SELECT x.[LEnd] FROM #LvCalc x
                         WHERE x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate]
                           AND x.[PayType] IN (N'Unpaid', N'SocialInsurance') AND x.[LEnd] >= p.[PStart] AND x.[LEnd] < p.[PEnd]) c
            WHERE p.[EmployeeId] = d.[EmployeeId] AND p.[WorkDate] = d.[WorkDate] AND p.[IsReqNonOt] = 1
              AND NOT EXISTS (SELECT 1 FROM #LvCalc x
                              WHERE x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate]
                                AND x.[PayType] IN (N'Unpaid', N'SocialInsurance') AND x.[LStart] <= c.[T] AND x.[LEnd] > c.[T]));
END;
GO

-- =========================================================================
-- 05 Mission — nguồn: dòng khoảng công tác của đơn ĐÃ DUYỆT trên các ngày đang tính (#MissionSrc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Src_Mission]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#MissionSrc') IS NULL RETURN;

    -- Mọi ngày của #Day, kể cả ngày sẽ bị bỏ qua (để ghi chú). Bảng khoảng công tác không lưu buổi → HalfDaySession NULL.
    INSERT #MissionSrc ([EmployeeId], [WorkDate], [MissionRequestId], [Unit], [HalfDaySession], [StartAt], [EndAt])
    SELECT r.[EmployeeId], i.[WorkDate], r.[Id], r.[Unit], NULL, i.[StartAt], i.[EndAt]
    FROM #Day d
    JOIN [dbo].[Ta_MissionRequests] r ON r.[EmployeeId] = d.[EmployeeId] AND r.[Status] = N'Approved'
                                      AND r.[FromDate] <= d.[WorkDate] AND r.[ToDate] >= d.[WorkDate]
    JOIN [dbo].[Ta_MissionRequestIntervals] i ON i.[MissionRequestId] = r.[Id] AND i.[WorkDate] = d.[WorkDate];
END;
GO

-- =========================================================================
-- 05 Mission — khoảng công tác đã duyệt (#MissionInt)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Mission]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Period') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL
       OR OBJECT_ID(N'tempdb..#MissionInt') IS NULL OR OBJECT_ID(N'tempdb..#LeaveInt') IS NULL OR OBJECT_ID(N'tempdb..#DayNote') IS NULL
       OR OBJECT_ID(N'tempdb..#MissionSrc') IS NULL RETURN;

    -- 1. Dòng khoảng công tác đã duyệt (bảng nguồn) trên các ngày đang tính.
    SELECT s.[EmployeeId], s.[WorkDate], s.[MissionRequestId], s.[Unit], s.[StartAt], s.[EndAt], d.[CanBeAbsent]
    INTO #MsSrc
    FROM #Day d
    JOIN #MissionSrc s ON s.[EmployeeId] = d.[EmployeeId] AND s.[WorkDate] = d.[WorkDate];

    IF NOT EXISTS (SELECT 1 FROM #MsSrc) RETURN;

    -- 2. Khoảng công tác theo đơn vị (A10): Day / MultiDay tính lại từ ca của ngày; HalfDay / Hour giữ giờ đã lưu.
    --    HitsRequired = khoảng giao ít nhất một period bắt buộc không OT (chỉ những period đó nhận công tác, D12).
    SELECT s.[EmployeeId], s.[WorkDate], s.[MissionRequestId], s.[CanBeAbsent], v.[MStart], v.[MEnd],
           CAST(CASE WHEN EXISTS (SELECT 1 FROM #Period p
                                  WHERE p.[EmployeeId] = s.[EmployeeId] AND p.[WorkDate] = s.[WorkDate] AND p.[IsReqNonOt] = 1
                                    AND p.[PStart] < v.[MEnd] AND p.[PEnd] > v.[MStart]) THEN 1 ELSE 0 END AS BIT) AS [HitsRequired]
    INTO #MsCalc
    FROM #MsSrc s
    LEFT JOIN #DayBound db ON db.[EmployeeId] = s.[EmployeeId] AND db.[WorkDate] = s.[WorkDate]
    CROSS APPLY (SELECT CASE WHEN s.[Unit] IN (N'Day', N'MultiDay') THEN db.[ReqStart] ELSE s.[StartAt] END AS [MStart],
                        CASE WHEN s.[Unit] IN (N'Day', N'MultiDay') THEN db.[ReqEnd] ELSE s.[EndAt] END AS [MEnd]) v;

    -- 3. Chỉ ngày có thể vắng (đang có hợp đồng, bắt buộc đi làm, không phải lễ) và khoảng chạm giờ bắt buộc mới nhận công tác.
    INSERT #MissionInt ([EmployeeId], [WorkDate], [MissionRequestId], [MStart], [MEnd])
    SELECT c.[EmployeeId], c.[WorkDate], c.[MissionRequestId], c.[MStart], c.[MEnd]
    FROM #MsCalc c
    WHERE c.[CanBeAbsent] = 1 AND c.[HitsRequired] = 1;

    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT c.[EmployeeId], c.[WorkDate],
           CASE WHEN c.[HitsRequired] = 0 THEN N'MissionIgnored_NoRequiredPeriod' ELSE N'MissionIgnored_NoRequiredDay' END
    FROM #MsCalc c
    WHERE c.[CanBeAbsent] = 0 OR c.[HitsRequired] = 0;

    -- 4. Công tác trùng nghỉ phép đã duyệt trên giờ bắt buộc: nghỉ thắng (Timeline), ở đây chỉ ghi chú cho HR.
    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT DISTINCT m.[EmployeeId], m.[WorkDate], N'MissionUnderLeave'
    FROM #MissionInt m
    JOIN #LeaveInt l ON l.[EmployeeId] = m.[EmployeeId] AND l.[WorkDate] = m.[WorkDate] AND l.[LStart] < m.[MEnd] AND m.[MStart] < l.[LEnd]
    CROSS APPLY (SELECT CASE WHEN m.[MStart] > l.[LStart] THEN m.[MStart] ELSE l.[LStart] END AS [OStart],
                        CASE WHEN m.[MEnd] < l.[LEnd] THEN m.[MEnd] ELSE l.[LEnd] END AS [OEnd]) o
    WHERE EXISTS (SELECT 1 FROM #Period p WHERE p.[EmployeeId] = m.[EmployeeId] AND p.[WorkDate] = m.[WorkDate]
                    AND p.[IsReqNonOt] = 1 AND p.[PStart] < o.[OEnd] AND p.[PEnd] > o.[OStart]);
END;
GO

-- =========================================================================
-- 06 Logs — nguồn: log đang hiệu lực trong khoảng đọc −1 … +3 ngày, chưa lọc theo cửa sổ (#LogSrc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Src_Logs]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#LogSrc') IS NULL RETURN;

    -- Chỉ log đang hiệu lực (log đã hủy không bao giờ vào). Chỉ nhân viên có ít nhất một ngày sẽ có cửa sổ log
    -- (có ca, không miễn chấm công) — Calc_Logs lọc tiếp theo cửa sổ của từng ngày.
    INSERT #LogSrc ([EmployeeId], [LogTime], [IsOutOfZone], [Source], [LogId])
    SELECT l.[EmployeeId], l.[LogTime], l.[IsOutOfZone], l.[Source], l.[Id]
    FROM [dbo].[Ta_AttendanceLogs] l
    WHERE l.[Status] = N'Active'
      AND l.[LogTime] >= DATEADD(DAY, -1, CAST(@FromDate AS DATETIME2(0)))
      AND l.[LogTime] < DATEADD(DAY, 3, CAST(@ToDate AS DATETIME2(0)))
      AND EXISTS (SELECT 1 FROM #Day d WHERE d.[EmployeeId] = l.[EmployeeId] AND d.[HasPeriods] = 1 AND d.[IsExempt] = 0);
END;
GO

-- =========================================================================
-- 06 Logs — cửa sổ log, cặp vào đầu / ra cuối, cặp giả của ngày miễn chấm công (#LogWindow, #RawLog, #LogPair)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Logs]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL OR OBJECT_ID(N'tempdb..#LogWindow') IS NULL
       OR OBJECT_ID(N'tempdb..#RawLog') IS NULL OR OBJECT_ID(N'tempdb..#LogPair') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL
       OR OBJECT_ID(N'tempdb..#LogSrc') IS NULL RETURN;

    -- Một cửa sổ cho mỗi ngày có ca: vào quanh giờ vào ca, ra quanh giờ ra ca (giờ ca không gồm period OT).
    -- Quy tắc log của ngày = của đổi ca theo ngày nếu có, không thì của ca (#Day.LogRuleId).
    -- Không có quy tắc log → mặc định của bảng Ta_LogRules: 120 / 240 / 240 / 360 phút, chống trùng 1 phút, có ghi chú (A31).
    INSERT #LogWindow ([EmployeeId], [WorkDate], [MinIn], [MaxIn], [MinOut], [MaxOut])
    SELECT d.[EmployeeId], d.[WorkDate],
           DATEADD(MINUTE, -ISNULL(r.[BeforeTimeInMinutes], 120), b.[NonOtStart]), DATEADD(MINUTE, ISNULL(r.[AfterTimeInMinutes], 240), b.[NonOtStart]),
           DATEADD(MINUTE, -ISNULL(r.[BeforeTimeOutMinutes], 240), b.[NonOtEnd]), DATEADD(MINUTE, ISNULL(r.[AfterTimeOutMinutes], 360), b.[NonOtEnd])
    FROM #Day d
    JOIN #DayBound b ON b.[EmployeeId] = d.[EmployeeId] AND b.[WorkDate] = d.[WorkDate]
    LEFT JOIN [dbo].[Ta_LogRules] r ON r.[Id] = d.[LogRuleId]
    WHERE d.[HasPeriods] = 1 AND d.[IsExempt] = 0;

    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT d.[EmployeeId], d.[WorkDate], N'DefaultLogRule'
    FROM #Day d
    JOIN #LogWindow w ON w.[EmployeeId] = d.[EmployeeId] AND w.[WorkDate] = d.[WorkDate]
    WHERE NOT EXISTS (SELECT 1 FROM [dbo].[Ta_LogRules] r WHERE r.[Id] = d.[LogRuleId]);

    -- Log nguồn (#LogSrc: đang hiệu lực, khoảng đọc −1 … +3 ngày); giờ cắt về phút. Hai mốc cửa sổ đều tính cả đầu mút.
    -- Cửa sổ của hai ngày liền nhau có thể chồng nhau: một log khi đó thuộc cả hai ngày công (A26).
    INSERT #RawLog ([EmployeeId], [WorkDate], [T], [IsOutOfZone], [Source], [LogId])
    SELECT w.[EmployeeId], w.[WorkDate], t.[T], l.[IsOutOfZone], l.[Source], l.[LogId]
    FROM #LogWindow w
    JOIN #LogSrc l ON l.[EmployeeId] = w.[EmployeeId]
    CROSS APPLY (SELECT CAST(DATEADD(MINUTE, DATEDIFF(MINUTE, '20000101', l.[LogTime]), '20000101') AS DATETIME2(0)) AS [T]) t
    WHERE (t.[T] >= w.[MinIn] AND t.[T] <= w.[MaxIn]) OR (t.[T] >= w.[MinOut] AND t.[T] <= w.[MaxOut]);

    -- Vào = log SỚM nhất trong cửa sổ vào; ra = log MUỘN nhất trong cửa sổ ra và sau giờ vào.
    -- Khoảng chống trùng (RejectDuplicateWithinMinutes của quy tắc log): log cách giờ vào KHÔNG QUÁ khoảng này là cùng
    -- một lần bấm nên không được làm giờ ra; khoảng 0 = chỉ cần ra sau vào.
    -- HasOutOfZoneLog: có log đang hiệu lực nào trong hai cửa sổ của ngày bị đánh dấu ngoài vùng.
    INSERT #LogPair ([EmployeeId], [WorkDate], [ActualIn], [ActualOut], [IsValid], [PairStatus], [HasOutOfZoneLog])
    SELECT w.[EmployeeId], w.[WorkDate], i.[ActualIn], o.[ActualOut],
           CAST(CASE WHEN i.[ActualIn] IS NOT NULL AND o.[ActualOut] IS NOT NULL AND o.[ActualOut] > i.[ActualIn] THEN 1 ELSE 0 END AS BIT),
           CASE WHEN i.[ActualIn] IS NULL AND o.[ActualOut] IS NULL THEN N'MissingInOut'
                WHEN i.[ActualIn] IS NULL THEN N'MissingIn'
                WHEN o.[ActualOut] IS NULL THEN N'MissingOut' END,
           CAST(ISNULL(z.[HasOutOfZone], 0) AS BIT)
    FROM #LogWindow w
    JOIN #Day d ON d.[EmployeeId] = w.[EmployeeId] AND d.[WorkDate] = w.[WorkDate]
    LEFT JOIN [dbo].[Ta_LogRules] lr ON lr.[Id] = d.[LogRuleId]
    OUTER APPLY (SELECT MIN(r.[T]) AS [ActualIn] FROM #RawLog r
                 WHERE r.[EmployeeId] = w.[EmployeeId] AND r.[WorkDate] = w.[WorkDate] AND r.[T] >= w.[MinIn] AND r.[T] <= w.[MaxIn]) i
    OUTER APPLY (SELECT MAX(r.[T]) AS [ActualOut] FROM #RawLog r
                 WHERE r.[EmployeeId] = w.[EmployeeId] AND r.[WorkDate] = w.[WorkDate] AND r.[T] >= w.[MinOut] AND r.[T] <= w.[MaxOut]
                   AND (i.[ActualIn] IS NULL OR r.[T] > DATEADD(MINUTE, ISNULL(lr.[RejectDuplicateWithinMinutes], 1), i.[ActualIn]))) o
    OUTER APPLY (SELECT MAX(CAST(r.[IsOutOfZone] AS INT)) AS [HasOutOfZone] FROM #RawLog r
                 WHERE r.[EmployeeId] = w.[EmployeeId] AND r.[WorkDate] = w.[WorkDate]) z;

    -- Giờ vào / ra báo ra ngoài kể cả khi chỉ có một phía; cặp giả của ngày miễn chấm công (IsSynthetic) không báo.
    UPDATE dc
    SET [FirstIn] = lp.[ActualIn], [LastOut] = lp.[ActualOut],
        [LogPairsJson] = CASE WHEN lp.[ActualIn] IS NULL AND lp.[ActualOut] IS NULL THEN NULL
                              ELSE N'[{"in":' + ISNULL(N'"' + CONVERT(NVARCHAR(19), lp.[ActualIn], 126) + N'"', N'null')
                                   + N',"out":' + ISNULL(N'"' + CONVERT(NVARCHAR(19), lp.[ActualOut], 126) + N'"', N'null') + N'}]' END,
        [HasOutOfZoneLog] = lp.[HasOutOfZoneLog]
    FROM #DayCalc dc
    JOIN #LogPair lp ON lp.[EmployeeId] = dc.[EmployeeId] AND lp.[WorkDate] = dc.[WorkDate]
    WHERE lp.[IsSynthetic] = 0;

    -- Ngày miễn chấm công (#Day.IsExempt = 1, thiết kế engine A15): không có cửa sổ log, không đọc log nào (dù có bấm).
    -- Ngày CÓ THỂ VẮNG (bắt buộc đi làm, không phải lễ, đang có hợp đồng) nhận một cặp giả phủ đúng giờ ca
    -- [NonOtStart, NonOtEnd]: có mặt đủ mọi period thường → không vắng, không trễ / sớm, đủ công ở mọi chế độ quy công.
    -- Cặp giả không ra ngoài giờ ca nên không sinh giờ làm trên period OT đứng trước / sau ca.
    -- Ngày lễ và ngày không bắt buộc KHÔNG có cặp giả: người miễn chấm công không "đi làm" những ngày đó.
    -- FirstIn / LastOut / LogPairsJson giữ NULL (IsSynthetic = 1).
    INSERT #LogPair ([EmployeeId], [WorkDate], [ActualIn], [ActualOut], [IsValid], [IsSynthetic], [PairStatus], [HasOutOfZoneLog])
    SELECT d.[EmployeeId], d.[WorkDate], b.[NonOtStart], b.[NonOtEnd], 1, 1, NULL, 0
    FROM #Day d
    JOIN #DayBound b ON b.[EmployeeId] = d.[EmployeeId] AND b.[WorkDate] = d.[WorkDate]
    WHERE d.[IsExempt] = 1 AND d.[HasPeriods] = 1 AND d.[CanBeAbsent] = 1 AND b.[NonOtEnd] > b.[NonOtStart];
END;
GO

-- =========================================================================
-- 07 OtIntervals — nguồn: đơn OT ĐÃ DUYỆT của các ngày đang tính (#OtSrc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Src_OtIntervals]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#OtSrc') IS NULL RETURN;

    INSERT #OtSrc ([EmployeeId], [WorkDate], [OtRequestId], [Mode], [StartAt], [EndAt], [BeforeNonOtHours], [CenterNonOtHours],
                   [AfterNonOtHours], [Compensation], [CreatedAtUtc])
    SELECT q.[EmployeeId], q.[WorkDate], q.[Id], q.[Mode], q.[StartAt], q.[EndAt], q.[BeforeNonOtHours], q.[CenterNonOtHours],
           q.[AfterNonOtHours], q.[Compensation], q.[CreatedAtUtc]
    FROM #Day d
    JOIN [dbo].[Ta_OtRequests] q ON q.[EmployeeId] = d.[EmployeeId] AND q.[WorkDate] = d.[WorkDate] AND q.[Status] = N'Approved';
END;
GO

-- =========================================================================
-- 07 OtIntervals — khoảng OT được duyệt ∩ log ∩ period, mức và hệ số (#OtInt, #DayBound.CenterOt*)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_OtIntervals]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Period') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL
       OR OBJECT_ID(N'tempdb..#LogPair') IS NULL OR OBJECT_ID(N'tempdb..#OtInt') IS NULL OR OBJECT_ID(N'tempdb..#DayNote') IS NULL
       OR OBJECT_ID(N'tempdb..#OtSrc') IS NULL RETURN;

    -- 1. Period OT nằm trong giờ ca (vd. OT trưa): khung của đơn "giữa ca" theo giờ.
    UPDATE b
    SET [CenterOtStart] = x.[S], [CenterOtEnd] = x.[E]
    FROM #DayBound b
    CROSS APPLY (SELECT MIN(p.[PStart]) AS [S], MAX(p.[PEnd]) AS [E]
                 FROM #Period p
                 WHERE p.[EmployeeId] = b.[EmployeeId] AND p.[WorkDate] = b.[WorkDate] AND p.[IsWorking] = 1 AND p.[OtIndex] > 0
                   AND p.[PStart] >= b.[NonOtStart] AND p.[PEnd] <= b.[NonOtEnd]) x
    WHERE x.[S] IS NOT NULL;

    -- 2. Đơn OT đã duyệt (bảng nguồn) của các ngày đang tính. Ngày không có ca (Q-OT-2) / miễn chấm công (A15): bỏ qua, ghi chú.
    SELECT s.[OtRequestId] AS [Id], s.[EmployeeId], s.[WorkDate], s.[Mode], s.[StartAt], s.[EndAt], s.[BeforeNonOtHours], s.[CenterNonOtHours],
           s.[AfterNonOtHours], s.[Compensation], s.[CreatedAtUtc], d.[HasPeriods], d.[IsExempt], d.[IsEmployed]
    INTO #OtSel
    FROM #Day d
    JOIN #OtSrc s ON s.[EmployeeId] = d.[EmployeeId] AND s.[WorkDate] = d.[WorkDate];

    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT DISTINCT s.[EmployeeId], s.[WorkDate], CASE WHEN s.[HasPeriods] = 0 THEN N'OtIgnored_NoShift' ELSE N'OtIgnored_Exempt' END
    FROM #OtSel s
    WHERE s.[IsEmployed] = 1 AND (s.[HasPeriods] = 0 OR s.[IsExempt] = 1);   -- ngày ngoài hợp đồng đã có trạng thái riêng

    -- 3. Khoảng đăng ký. Priority: đơn tạo trước thắng phần chồng lấn; period tự duyệt xếp sau mọi đơn.
    CREATE TABLE #OtReg (
        [RegId] INT IDENTITY(1, 1) NOT NULL PRIMARY KEY,
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [OtRequestId] UNIQUEIDENTIFIER NULL,
        [Compensation] NVARCHAR(10) NOT NULL,
        [IsAuto] BIT NOT NULL,
        [CreatedAtUtc] DATETIME2 NULL,
        [AutoPeriodSeq] INT NULL,
        [RStart] DATETIME2(0) NOT NULL,
        [REnd] DATETIME2(0) NOT NULL,
        [Priority] INT NULL);

    INSERT #OtReg ([EmployeeId], [WorkDate], [OtRequestId], [Compensation], [IsAuto], [CreatedAtUtc], [RStart], [REnd])
    SELECT s.[EmployeeId], s.[WorkDate], s.[Id], s.[Compensation], 0, s.[CreatedAtUtc], v.[RStart], v.[REnd]
    FROM #OtSel s
    JOIN #DayBound b ON b.[EmployeeId] = s.[EmployeeId] AND b.[WorkDate] = s.[WorkDate]
    CROSS APPLY (
        -- TimeRange: giờ tuyệt đối đã lưu, cắt về phút như log.
        SELECT CAST(DATEADD(MINUTE, DATEDIFF(MINUTE, '20000101', s.[StartAt]), '20000101') AS DATETIME2(0)) AS [RStart],
               CAST(DATEADD(MINUTE, DATEDIFF(MINUTE, '20000101', s.[EndAt]), '20000101') AS DATETIME2(0)) AS [REnd]
        WHERE s.[Mode] = N'TimeRange'
        UNION ALL
        -- ByHour: trước / giữa / sau giờ ca.
        SELECT r.[RStart], r.[REnd]
        FROM (VALUES (1, CAST(ROUND(ISNULL(s.[BeforeNonOtHours], 0) * 60, 0) AS INT)),
                     (2, CAST(ROUND(ISNULL(s.[CenterNonOtHours], 0) * 60, 0) AS INT)),
                     (3, CAST(ROUND(ISNULL(s.[AfterNonOtHours], 0) * 60, 0) AS INT))) h([Part], [M])
        CROSS APPLY (SELECT CASE h.[Part] WHEN 1 THEN DATEADD(MINUTE, -h.[M], b.[NonOtStart])
                                          WHEN 2 THEN b.[CenterOtStart]
                                          ELSE b.[NonOtEnd] END AS [RStart],
                            CASE h.[Part] WHEN 1 THEN b.[NonOtStart]
                                          WHEN 2 THEN CASE WHEN DATEADD(MINUTE, h.[M], b.[CenterOtStart]) < b.[CenterOtEnd]
                                                           THEN DATEADD(MINUTE, h.[M], b.[CenterOtStart]) ELSE b.[CenterOtEnd] END
                                          ELSE DATEADD(MINUTE, h.[M], b.[NonOtEnd]) END AS [REnd]) r
        WHERE s.[Mode] = N'ByHour' AND h.[M] > 0 AND r.[RStart] IS NOT NULL
    ) v
    WHERE s.[HasPeriods] = 1 AND s.[IsExempt] = 0 AND v.[REnd] > v.[RStart];

    -- Period tự duyệt OT (A16): cả period là đăng ký, trả tiền.
    INSERT #OtReg ([EmployeeId], [WorkDate], [OtRequestId], [Compensation], [IsAuto], [AutoPeriodSeq], [RStart], [REnd])
    SELECT p.[EmployeeId], p.[WorkDate], NULL, N'Pay', 1, p.[PeriodSeq], p.[PStart], p.[PEnd]
    FROM #Period p
    JOIN #Day d ON d.[EmployeeId] = p.[EmployeeId] AND d.[WorkDate] = p.[WorkDate]
    WHERE p.[AutoApproveOt] = 1 AND p.[IsWorking] = 1 AND d.[HasPeriods] = 1 AND d.[IsExempt] = 0;

    IF NOT EXISTS (SELECT 1 FROM #OtReg) RETURN;

    UPDATE g
    SET [Priority] = x.[Rn]
    FROM #OtReg g
    JOIN (SELECT r.[RegId], ROW_NUMBER() OVER (PARTITION BY r.[EmployeeId], r.[WorkDate]
                                             ORDER BY r.[IsAuto], r.[CreatedAtUtc], r.[OtRequestId], r.[AutoPeriodSeq], r.[RStart]) AS [Rn]
          FROM #OtReg r) x ON x.[RegId] = g.[RegId];

    -- 4. Đăng ký ∩ cặp log hợp lệ ∩ period được OT (F11).
    SELECT g.[EmployeeId], g.[WorkDate], p.[PeriodSeq], g.[OtRequestId], g.[Compensation], g.[Priority], x.[FStart], x.[FEnd]
    INTO #OtCand
    FROM #OtReg g
    JOIN #Day d ON d.[EmployeeId] = g.[EmployeeId] AND d.[WorkDate] = g.[WorkDate]
    JOIN #LogPair lp ON lp.[EmployeeId] = g.[EmployeeId] AND lp.[WorkDate] = g.[WorkDate] AND lp.[IsValid] = 1
    JOIN #Period p ON p.[EmployeeId] = g.[EmployeeId] AND p.[WorkDate] = g.[WorkDate]
    CROSS APPLY (SELECT (SELECT MAX(v.[T]) FROM (VALUES (g.[RStart]), (lp.[ActualIn]), (p.[PStart])) v([T])) AS [FStart],
                        (SELECT MIN(v.[T]) FROM (VALUES (g.[REnd]), (lp.[ActualOut]), (p.[PEnd])) v([T])) AS [FEnd]) x
    WHERE p.[IsWorking] = 1 AND (p.[OtIndex] > 0 OR d.[IsRequiredDay] = 0 OR d.[IsHoliday] = 1)
      AND x.[FEnd] > x.[FStart];

    IF NOT EXISTS (SELECT 1 FROM #OtCand) RETURN;

    -- 5. Cắt thành mảnh: mốc = đầu / cuối mọi khoảng + ranh giới khung đêm (pháp nhân; không có thiết lập → 22:00–06:00,
    --    ba khung neo ở ngày công − 1 / 0 / + 1 như phase Night) nằm trong khoảng. Mỗi mảnh thuộc khoảng có Priority nhỏ nhất
    --    phủ nó, nên mỗi phút OT chỉ đếm một lần, và mảnh nằm trọn trong hoặc ngoài khung đêm.
    SELECT d.[EmployeeId], d.[WorkDate], w.[NS], w.[NE]
    INTO #OtNight
    FROM #Day d
    LEFT JOIN [dbo].[Ta_LegalEntitySettings] st ON st.[LegalEntityId] = d.[LegalEntityId]
    CROSS APPLY (SELECT ISNULL(st.[NightStartMinutes], 1320) AS [NS0], ISNULL(st.[NightEndMinutes], 360) AS [NE0]) n
    CROSS APPLY (VALUES (-1), (0), (1)) a([DayShift])
    CROSS APPLY (SELECT DATEADD(MINUTE, n.[NS0], DATEADD(DAY, a.[DayShift], CAST(d.[WorkDate] AS DATETIME2(0)))) AS [NS],
                        DATEADD(MINUTE, n.[NE0] + CASE WHEN n.[NS0] > n.[NE0] THEN 1440 ELSE 0 END,
                                DATEADD(DAY, a.[DayShift], CAST(d.[WorkDate] AS DATETIME2(0)))) AS [NE]) w
    WHERE EXISTS (SELECT 1 FROM #OtCand c WHERE c.[EmployeeId] = d.[EmployeeId] AND c.[WorkDate] = d.[WorkDate]);

    SELECT c.[EmployeeId], c.[WorkDate], c.[PeriodSeq], c.[FStart] AS [T] INTO #OtPoint FROM #OtCand c
    UNION
    SELECT c.[EmployeeId], c.[WorkDate], c.[PeriodSeq], c.[FEnd] FROM #OtCand c
    UNION
    SELECT c.[EmployeeId], c.[WorkDate], c.[PeriodSeq], n.[NS]
    FROM #OtCand c JOIN #OtNight n ON n.[EmployeeId] = c.[EmployeeId] AND n.[WorkDate] = c.[WorkDate]
    WHERE n.[NS] > c.[FStart] AND n.[NS] < c.[FEnd]
    UNION
    SELECT c.[EmployeeId], c.[WorkDate], c.[PeriodSeq], n.[NE]
    FROM #OtCand c JOIN #OtNight n ON n.[EmployeeId] = c.[EmployeeId] AND n.[WorkDate] = c.[WorkDate]
    WHERE n.[NE] > c.[FStart] AND n.[NE] < c.[FEnd];

    SELECT pt.[EmployeeId], pt.[WorkDate], pt.[PeriodSeq], pt.[T] AS [PieceStart],
           LEAD(pt.[T]) OVER (PARTITION BY pt.[EmployeeId], pt.[WorkDate], pt.[PeriodSeq] ORDER BY pt.[T]) AS [PieceEnd]
    INTO #OtPiece
    FROM #OtPoint pt;

    -- 6. Chủ của mỗi mảnh, mức OT và hệ số (A6), rồi ghi #OtInt.
    INSERT #OtInt ([EmployeeId], [WorkDate], [PeriodSeq], [OtRequestId], [Compensation], [FStart], [FEnd], [RawMinutes], [NightRawMinutes],
                   [Bucket], [RatePercent])
    SELECT pc.[EmployeeId], pc.[WorkDate], pc.[PeriodSeq], o.[OtRequestId], o.[Compensation], pc.[PieceStart], pc.[PieceEnd],
           DATEDIFF(MINUTE, pc.[PieceStart], pc.[PieceEnd]),
           CASE WHEN nt.[IsNight] = 1 THEN DATEDIFF(MINUTE, pc.[PieceStart], pc.[PieceEnd]) ELSE 0 END,
           lv.[Bucket], lv.[Rate]
    FROM #OtPiece pc
    JOIN #Period p ON p.[EmployeeId] = pc.[EmployeeId] AND p.[WorkDate] = pc.[WorkDate] AND p.[PeriodSeq] = pc.[PeriodSeq]
    JOIN #Day d ON d.[EmployeeId] = pc.[EmployeeId] AND d.[WorkDate] = pc.[WorkDate]
    CROSS APPLY (SELECT TOP (1) c.[OtRequestId], c.[Compensation]
                 FROM #OtCand c
                 WHERE c.[EmployeeId] = pc.[EmployeeId] AND c.[WorkDate] = pc.[WorkDate] AND c.[PeriodSeq] = pc.[PeriodSeq]
                   AND c.[FStart] <= pc.[PieceStart] AND c.[FEnd] >= pc.[PieceEnd]
                 ORDER BY c.[Priority]) o
    CROSS APPLY (SELECT CAST(CASE WHEN EXISTS (SELECT 1 FROM #OtNight n
                                               WHERE n.[EmployeeId] = pc.[EmployeeId] AND n.[WorkDate] = pc.[WorkDate]
                                                 AND n.[NS] <= pc.[PieceStart] AND n.[NE] >= pc.[PieceEnd]) THEN 1 ELSE 0 END AS BIT) AS [IsNight]) nt
    OUTER APPLY (SELECT TOP (1) l.[OtIndex], l.[RatePercent] FROM [dbo].[Ta_OtScaleLines] l
                 WHERE l.[OtScaleSetId] = d.[OtScaleSetId] AND l.[OtIndex] = p.[OtIndex]) byIndex
    OUTER APPLY (SELECT TOP (1) l.[OtIndex], l.[RatePercent] FROM [dbo].[Ta_OtScaleLines] l
                 WHERE l.[OtScaleSetId] = d.[OtScaleSetId] AND l.[DayType] = d.[OtDayType]
                   AND (l.[IsNight] = 0 OR (l.[IsNight] = 1 AND nt.[IsNight] = 1))
                 ORDER BY l.[IsNight] DESC) byDay
    CROSS APPLY (SELECT CASE WHEN p.[OtIndex] > 0 AND d.[OtDayType] = N'Workday' THEN p.[OtIndex]
                             WHEN byDay.[OtIndex] IS NOT NULL THEN byDay.[OtIndex]
                             WHEN p.[OtIndex] > 0 THEN p.[OtIndex] END AS [Bucket],
                        CASE WHEN p.[OtIndex] > 0 AND d.[OtDayType] = N'Workday' THEN byIndex.[RatePercent]
                             WHEN byDay.[OtIndex] IS NOT NULL THEN byDay.[RatePercent]
                             WHEN p.[OtIndex] > 0 THEN byIndex.[RatePercent] END AS [Rate]) lv
    WHERE pc.[PieceEnd] > pc.[PieceStart];

    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT DISTINCT x.[EmployeeId], x.[WorkDate], N'OtScaleMissing'
    FROM #OtInt x WHERE x.[Bucket] IS NULL;
END;
GO

-- =========================================================================
-- THỦ TỤC ĐIỀU PHỐI
-- Result set 1 DailyResult (luôn có): một dòng cho mỗi (nhân viên, ngày) mà nhân viên thuộc @LegalEntityId, xếp theo ngày rồi nhân viên.
-- Result set 2 OtRequestResult (luôn có): phút OT theo từng đơn (đơn NULL = period tự duyệt) — Application dùng cho sổ nghỉ bù.
-- @IsDebug = 1 trả thêm, theo thứ tự: LogPair, PeriodCalculation, LeaveInterval, MissionInterval, OtCalculation, RoundingResult, Timeline.
-- Fail-closed: thiếu người dùng / người dùng bị khoá / không có quyền ta.timecard.view tại pháp nhân / khoảng ngày sai
--              hoặc quá 62 ngày → hai result set RỖNG (đủ cột), không lỗi.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calculate]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @EmployeeIds [dbo].[GuidList] READONLY,     -- rỗng = mọi nhân viên của pháp nhân
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,                        -- tối đa 62 ngày một lần gọi
    @IsDebug BIT = 0
AS
BEGIN
    SET NOCOUNT ON;

    -- ---------------------------------------------------------------- Bảng tạm (hợp đồng giữa các phase)
    CREATE TABLE #EmpInput ([EmployeeId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);

    CREATE TABLE #Emp (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
        [FirstStart] DATE NULL,                 -- ngày bắt đầu hợp đồng sớm nhất
        [LastEnd] DATE NULL,                    -- ngày kết thúc hợp đồng muộn nhất (9999-12-31 = chưa kết thúc)
        [HasEmploymentRows] BIT NOT NULL);

    CREATE TABLE #Day (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NULL,
        [PeriodId] UNIQUEIDENTIFIER NULL,
        [PeriodStatus] NVARCHAR(20) NULL,
        [ScheduleSource] NVARCHAR(20) NOT NULL,
        [DailyPatternId] UNIQUEIDENTIFIER NULL,
        [ShiftId] UNIQUEIDENTIFIER NULL,
        [ShiftName] NVARCHAR(200) NULL,
        [ResolvedDayType] NVARCHAR(10) NULL,    -- giá trị của fn_Ta_ResolveSchedule (NULL = không có lịch)
        [DayType] NVARCHAR(10) NOT NULL,        -- giá trị lưu: Workday | Weekend | Holiday
        [HolidayName] NVARCHAR(200) NULL,
        [RequiredOneShift] BIT NOT NULL,
        [HasEmployment] BIT NOT NULL,
        [ShiftCardCountShift] DECIMAL(6, 3) NOT NULL DEFAULT (0),   -- công của ca (chưa xét ngày có bắt buộc hay không)
        [TheoryNonOtMinutes] INT NOT NULL DEFAULT (0),
        [LogRuleId] UNIQUEIDENTIFIER NULL,
        [LateEarlyRuleId] UNIQUEIDENTIFIER NULL,
        [GeneralRuleId] UNIQUEIDENTIFIER NULL,
        [OtScaleSetId] UNIQUEIDENTIFIER NULL,
        [IsExempt] BIT NOT NULL DEFAULT (0),                        -- miễn chấm công (T13)
        [NightStartMin] INT NOT NULL DEFAULT (1320),                -- khung giờ đêm của pháp nhân (T14)
        [NightEndMin] INT NOT NULL DEFAULT (360),
        [IsBeforeJoined] BIT NOT NULL,
        [IsAfterStopped] BIT NOT NULL,
        [IsEmployed] BIT NOT NULL,
        [IsHoliday] BIT NOT NULL,
        [IsRequiredDay] BIT NOT NULL,           -- có ca và mẫu ngày bắt buộc đi làm
        [CanBeAbsent] BIT NOT NULL,             -- đang có hợp đồng + bắt buộc đi làm + không phải lễ: điều kiện của Vắng và công thường
        [HasPeriods] BIT NOT NULL,              -- đang có hợp đồng + có ca: ngày có period để tính
        [OtDayType] NVARCHAR(10) NOT NULL,      -- loại ngày để tra bộ hệ số OT: Holiday | Weekend (ngày không bắt buộc) | Workday
        [ContextStatus] NVARCHAR(30) NULL,      -- BeforeJoinedDate | AfterStoppedDate | NoSchedule
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    -- ---------------------------------------------------------------- Bảng NGUỒN (0177): dữ liệu nhân viên thô mà phase lấy vào cần.
    -- Tính công thật: sp_Ta_Timecard_Src_<Phase> điền ngay trước phase. Giả lập: thủ tục giả lập điền từ đầu vào.
    CREATE TABLE #DaySrc (                      -- Context: từng ngày đã resolve
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LegalEntityId] UNIQUEIDENTIFIER NOT NULL,
        [BranchId] UNIQUEIDENTIFIER NULL,
        [OrgUnitId] UNIQUEIDENTIFIER NULL,
        [PeriodId] UNIQUEIDENTIFIER NULL,
        [PeriodStatus] NVARCHAR(20) NULL,
        [ScheduleSource] NVARCHAR(20) NOT NULL,
        [DailyPatternId] UNIQUEIDENTIFIER NULL,
        [ShiftId] UNIQUEIDENTIFIER NULL,
        [ResolvedDayType] NVARCHAR(10) NULL,    -- Workday | Weekend | Holiday của lịch (NULL = không có lịch)
        [HolidayName] NVARCHAR(200) NULL,
        [RequiredOneShift] BIT NOT NULL,
        [HasEmployment] BIT NOT NULL,
        [IsBeforeJoined] BIT NOT NULL,
        [IsAfterStopped] BIT NOT NULL,
        [OverrideLogRuleId] UNIQUEIDENTIFIER NULL,          -- quy tắc thay thế của đổi ca theo ngày (NULL = theo ca)
        [OverrideLateEarlyRuleId] UNIQUEIDENTIFIER NULL,
        [OverrideGeneralRuleId] UNIQUEIDENTIFIER NULL,
        [ProfileIsExempt] BIT NOT NULL DEFAULT (0),         -- hồ sơ chấm công của nhân viên miễn chấm công
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #LateEarlySrc (                -- Allowance: Σ phút của đơn vào trễ / ra sớm đã duyệt theo ngày
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LateInMinutes] INT NOT NULL,
        [EarlyOutMinutes] INT NOT NULL);
    CREATE CLUSTERED INDEX [IX_LateEarlySrc] ON #LateEarlySrc ([EmployeeId], [WorkDate]);

    CREATE TABLE #LeaveSrc (                    -- Leave: khoảng nghỉ đã duyệt
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LeaveRequestId] UNIQUEIDENTIFIER NULL,
        [LeaveTypeId] UNIQUEIDENTIFIER NOT NULL,
        [Unit] NVARCHAR(10) NOT NULL,           -- Day | HalfDay | Hour
        [HalfDaySession] NVARCHAR(2) NULL,      -- AM | PM khi HalfDay
        [StartAt] DATETIME2(0) NOT NULL,
        [EndAt] DATETIME2(0) NOT NULL);
    CREATE CLUSTERED INDEX [IX_LeaveSrc] ON #LeaveSrc ([EmployeeId], [WorkDate]);

    CREATE TABLE #MissionSrc (                  -- Mission: khoảng công tác đã duyệt
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [MissionRequestId] UNIQUEIDENTIFIER NULL,
        [Unit] NVARCHAR(10) NOT NULL,           -- Hour | HalfDay | Day | MultiDay
        [HalfDaySession] NVARCHAR(2) NULL,
        [StartAt] DATETIME2(0) NOT NULL,
        [EndAt] DATETIME2(0) NOT NULL);
    CREATE CLUSTERED INDEX [IX_MissionSrc] ON #MissionSrc ([EmployeeId], [WorkDate]);

    CREATE TABLE #LogSrc (                      -- Logs: log đang hiệu lực, chưa lọc theo cửa sổ
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [LogTime] DATETIME2(0) NOT NULL,
        [IsOutOfZone] BIT NOT NULL,
        [Source] NVARCHAR(20) NOT NULL,
        [LogId] UNIQUEIDENTIFIER NOT NULL);
    CREATE CLUSTERED INDEX [IX_LogSrc] ON #LogSrc ([EmployeeId], [LogTime]);

    CREATE TABLE #OtSrc (                       -- OtIntervals: đơn OT đã duyệt
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [OtRequestId] UNIQUEIDENTIFIER NOT NULL,
        [Mode] NVARCHAR(10) NOT NULL,           -- TimeRange | ByHour
        [StartAt] DATETIME2(0) NULL,
        [EndAt] DATETIME2(0) NULL,
        [BeforeNonOtHours] DECIMAL(5, 2) NULL,
        [CenterNonOtHours] DECIMAL(5, 2) NULL,
        [AfterNonOtHours] DECIMAL(5, 2) NULL,
        [Compensation] NVARCHAR(10) NOT NULL,   -- Pay | CompOff
        [CreatedAtUtc] DATETIME2 NOT NULL);     -- thứ tự ưu tiên khi chồng lấn
    CREATE CLUSTERED INDEX [IX_OtSrc] ON #OtSrc ([EmployeeId], [WorkDate]);

    CREATE TABLE #Period (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [PStart] DATETIME2(0) NOT NULL,
        [PEnd] DATETIME2(0) NOT NULL,
        [PeriodMinutes] INT NOT NULL,
        [IsWorking] BIT NOT NULL,
        [IsRequired] BIT NOT NULL,
        [UseForCardCount] BIT NOT NULL,
        [OtIndex] TINYINT NOT NULL,
        [AutoApproveOt] BIT NOT NULL,
        [IsReqNonOt] BIT NOT NULL,              -- period làm việc, bắt buộc, không phải OT
        [IsCardPeriod] BIT NOT NULL,            -- period làm việc, dùng quy công, không phải OT
        PRIMARY KEY ([EmployeeId], [WorkDate], [PeriodSeq]));

    CREATE TABLE #DayBound (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [ReqStart] DATETIME2(0) NULL,           -- đầu / cuối các period bắt buộc
        [ReqEnd] DATETIME2(0) NULL,
        [NonOtStart] DATETIME2(0) NULL,         -- giờ vào / ra ca (không gồm period OT)
        [NonOtEnd] DATETIME2(0) NULL,
        [CenterOtStart] DATETIME2(0) NULL,      -- period OT nằm trong giờ ca (T25)
        [CenterOtEnd] DATETIME2(0) NULL,
        [ReqMinutes] INT NOT NULL DEFAULT (0),
        [CardDenMinutes] INT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #Allow (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [AllowLate] INT NOT NULL DEFAULT (0),
        [AllowEarly] INT NOT NULL DEFAULT (0),
        [BasedOnShiftEndPoints] BIT NOT NULL DEFAULT (1),
        [ApplyOnHoliday] BIT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #LeaveInt (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [LeaveRequestId] UNIQUEIDENTIFIER NULL,
        [Unit] NVARCHAR(10) NULL,
        [PayType] NVARCHAR(20) NOT NULL,        -- Paid | Unpaid | SocialInsurance
        [LStart] DATETIME2(0) NOT NULL,
        [LEnd] DATETIME2(0) NOT NULL);

    CREATE TABLE #MissionInt (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [MissionRequestId] UNIQUEIDENTIFIER NULL,
        [MStart] DATETIME2(0) NOT NULL,
        [MEnd] DATETIME2(0) NOT NULL);

    CREATE TABLE #LogWindow (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [MinIn] DATETIME2(0) NOT NULL,
        [MaxIn] DATETIME2(0) NOT NULL,
        [MinOut] DATETIME2(0) NOT NULL,
        [MaxOut] DATETIME2(0) NOT NULL,
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #RawLog (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [T] DATETIME2(0) NOT NULL,
        [IsOutOfZone] BIT NOT NULL,
        [Source] NVARCHAR(20) NOT NULL,
        [LogId] UNIQUEIDENTIFIER NOT NULL);
    CREATE CLUSTERED INDEX [IX_RawLog] ON #RawLog ([EmployeeId], [WorkDate], [T]);

    CREATE TABLE #LogPair (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [ActualIn] DATETIME2(0) NULL,
        [ActualOut] DATETIME2(0) NULL,
        [IsValid] BIT NOT NULL DEFAULT (0),     -- đủ vào + ra và ra sau vào: chỉ cặp hợp lệ mới được dùng để nhận diện có mặt
        [IsSynthetic] BIT NOT NULL DEFAULT (0), -- cặp giả của ngày miễn chấm công (T13): không báo FirstIn / LastOut
        [PairStatus] NVARCHAR(20) NULL,         -- NULL | MissingIn | MissingOut | MissingInOut
        [HasOutOfZoneLog] BIT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    CREATE TABLE #OtInt (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [OtRequestId] UNIQUEIDENTIFIER NULL,    -- NULL = period tự duyệt OT
        [Compensation] NVARCHAR(10) NOT NULL,   -- Pay | CompOff
        [FStart] DATETIME2(0) NOT NULL,         -- đăng ký ∩ log ∩ period
        [FEnd] DATETIME2(0) NOT NULL,
        [RawMinutes] INT NOT NULL,
        [NightRawMinutes] INT NOT NULL DEFAULT (0),
        [Bucket] TINYINT NULL,                  -- mức OT 1..10; NULL = không tra được hệ số
        [RatePercent] DECIMAL(7, 2) NULL);
    CREATE CLUSTERED INDEX [IX_OtInt] ON #OtInt ([EmployeeId], [WorkDate], [PeriodSeq], [FStart]);

    CREATE TABLE #TimePoint (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [T] DATETIME2(0) NOT NULL,
        PRIMARY KEY ([EmployeeId], [WorkDate], [PeriodSeq], [T]));

    CREATE TABLE #Seg (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [SegStart] DATETIME2(0) NOT NULL,
        [SegEnd] DATETIME2(0) NOT NULL,
        [SegMinutes] INT NOT NULL,
        [HasPaid] BIT NOT NULL DEFAULT (0),
        [HasSI] BIT NOT NULL DEFAULT (0),
        [HasUnpaid] BIT NOT NULL DEFAULT (0),
        [HasMission] BIT NOT NULL DEFAULT (0),
        [HasInOut] BIT NOT NULL DEFAULT (0),
        [HasOt] BIT NOT NULL DEFAULT (0),
        [SegType] NVARCHAR(10) NULL,            -- Break | Leave | Mission | Working | Absent | Outside
        [LeavePay] NVARCHAR(20) NULL,
        [HasOverlapConflict] BIT NOT NULL DEFAULT (0),
        [NightMinutes] INT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate], [PeriodSeq], [SegStart]));

    CREATE TABLE #PeriodCalc (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [PeriodMinutes] INT NOT NULL,
        [WorkMinutes] INT NOT NULL DEFAULT (0),
        [WorkNonOtMinutes] INT NOT NULL DEFAULT (0),
        [WorkCardMinutes] INT NOT NULL DEFAULT (0),
        [PaidMinutes] INT NOT NULL DEFAULT (0),
        [SiMinutes] INT NOT NULL DEFAULT (0),
        [UnpaidMinutes] INT NOT NULL DEFAULT (0),
        [MissionMinutes] INT NOT NULL DEFAULT (0),
        [AbsentMinutes] INT NOT NULL DEFAULT (0),
        [AbsentCardMinutes] INT NOT NULL DEFAULT (0),
        [RawLogMinutes] INT NOT NULL DEFAULT (0),
        [NightMinutes] INT NOT NULL DEFAULT (0),
        [NightNonOtMinutes] INT NOT NULL DEFAULT (0),
        [LateMinutes] INT NOT NULL DEFAULT (0),         -- vắng trước giờ vào (T12)
        [EarlyMinutes] INT NOT NULL DEFAULT (0),        -- vắng sau giờ ra (T12)
        [HasOverlapConflict] BIT NOT NULL DEFAULT (0),
        [IsBalanced] BIT NOT NULL DEFAULT (1),
        [BalanceDiff] INT NOT NULL DEFAULT (0),
        PRIMARY KEY ([EmployeeId], [WorkDate], [PeriodSeq]));

    CREATE TABLE #OtResult (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [OtRequestId] UNIQUEIDENTIFIER NULL,
        [Compensation] NVARCHAR(10) NOT NULL,
        [PeriodSeq] INT NOT NULL,
        [OtIndex] TINYINT NULL,                 -- mức OT được xếp
        [RatePercent] DECIMAL(7, 2) NULL,       -- hệ số của mức đó (quy đổi nghỉ bù nhân hệ số — quyết định 2026-12-05)
        [RawMinutes] INT NOT NULL,
        [RealMinutes] INT NOT NULL,
        [ApprovedMinutes] INT NOT NULL);

    CREATE TABLE #DayNote (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [Note] NVARCHAR(200) NOT NULL);         -- phase nào cũng ghi được; Finalize gộp vào DebugNote

    -- Mọi cột kết quả của ngày không nằm ở #Day; một dòng cho mỗi dòng #Day, mặc định 0.
    CREATE TABLE #DayCalc (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL,
        [WorkDate] DATE NOT NULL,
        [FirstIn] DATETIME2(0) NULL,
        [LastOut] DATETIME2(0) NULL,
        [LogPairsJson] NVARCHAR(2000) NULL,
        [RequiredMinutes] INT NOT NULL DEFAULT (0),
        [RawLogMinutes] INT NOT NULL DEFAULT (0),
        [WorkMinutes] INT NOT NULL DEFAULT (0),             -- trước làm tròn: mọi đoạn Working
        [WorkNonOtMinutes] INT NOT NULL DEFAULT (0),        -- trước làm tròn: đoạn Working trên period thường
        [WorkCardMinutes] INT NOT NULL DEFAULT (0),         -- đoạn Working trên period quy công
        [WorkingMinutes] INT NOT NULL DEFAULT (0),          -- sau làm tròn (Rounding)
        [NonOtMinutes] INT NOT NULL DEFAULT (0),            -- sau làm tròn (Rounding)
        [PaidLeaveMinutes] INT NOT NULL DEFAULT (0),
        [UnpaidLeaveMinutes] INT NOT NULL DEFAULT (0),
        [SocialInsuranceLeaveMinutes] INT NOT NULL DEFAULT (0),
        [MissionMinutes] INT NOT NULL DEFAULT (0),
        [AbsentMinutes] INT NOT NULL DEFAULT (0),
        [AbsentCardMinutes] INT NOT NULL DEFAULT (0),
        [GraceMinutes] INT NOT NULL DEFAULT (0),            -- phút vắng được châm chước nhờ ngưỡng trễ / sớm (LateEarly)
        [TotalMinutesForCardCount] INT NOT NULL DEFAULT (0),
        [NightMinutes] INT NOT NULL DEFAULT (0),
        [NightNonOtMinutes] INT NOT NULL DEFAULT (0),
        [RealLateMinutes] INT NOT NULL DEFAULT (0),
        [CalculatedLateMinutes] INT NOT NULL DEFAULT (0),
        [RealEarlyMinutes] INT NOT NULL DEFAULT (0),
        [CalculatedEarlyMinutes] INT NOT NULL DEFAULT (0),
        [OtRealMinutes] INT NOT NULL DEFAULT (0),
        [OtApprovedMinutes] INT NOT NULL DEFAULT (0),
        [Ot1Minutes] INT NOT NULL DEFAULT (0),
        [Ot2Minutes] INT NOT NULL DEFAULT (0),
        [Ot3Minutes] INT NOT NULL DEFAULT (0),
        [Ot4Minutes] INT NOT NULL DEFAULT (0),
        [Ot5Minutes] INT NOT NULL DEFAULT (0),
        [Ot6Minutes] INT NOT NULL DEFAULT (0),
        [Ot7Minutes] INT NOT NULL DEFAULT (0),
        [Ot8Minutes] INT NOT NULL DEFAULT (0),
        [Ot9Minutes] INT NOT NULL DEFAULT (0),
        [Ot10Minutes] INT NOT NULL DEFAULT (0),
        [OtCompOffMinutes] INT NOT NULL DEFAULT (0),
        [ShiftCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [WorkingCardCountRaw] DECIMAL(18, 6) NOT NULL DEFAULT (0),  -- trước làm tròn / chặn
        [WorkingCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [LeavePaidCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [LeaveUnpaidCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [LeaveSocialInsuranceCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [MissionCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [AbsentCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [HolidayCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [RecognizedCardCount] DECIMAL(6, 3) NOT NULL DEFAULT (0),
        [IsInvalidBalance] BIT NOT NULL DEFAULT (0),
        [HasOverlapConflict] BIT NOT NULL DEFAULT (0),
        [HasOutOfZoneLog] BIT NOT NULL DEFAULT (0),
        [CalculationStatus] NVARCHAR(30) NULL,
        [DebugNote] NVARCHAR(1000) NULL,
        PRIMARY KEY ([EmployeeId], [WorkDate]));

    -- ---------------------------------------------------------------- Kiểm tra đầu vào + phạm vi (fail-closed)
    IF @LegalEntityId IS NOT NULL AND @FromDate IS NOT NULL AND @ToDate IS NOT NULL
       AND @ToDate >= @FromDate AND DATEDIFF(DAY, @FromDate, @ToDate) <= 61
       AND EXISTS (SELECT 1 FROM [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', @LegalEntityId))
    BEGIN
        INSERT #EmpInput ([EmployeeId]) SELECT i.[Id] FROM @EmployeeIds i;

        -- Thủ tục nguồn của phase N chạy ngay trước phase N (nguồn sau Context cần #Day đã có).
        EXEC [dbo].[sp_Ta_Timecard_Src_Context] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Context] @LegalEntityId, @FromDate, @ToDate;
        INSERT #DayCalc ([EmployeeId], [WorkDate]) SELECT d.[EmployeeId], d.[WorkDate] FROM #Day d;

        EXEC [dbo].[sp_Ta_Timecard_Calc_Periods] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Src_Allowance] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Allowance] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Src_Leave] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Leave] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Src_Mission] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Mission] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Src_Logs] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Logs] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Src_OtIntervals] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_OtIntervals] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Timeline] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Night] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_PeriodCalc] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_LateEarly] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_OtBuckets] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_HolidayCard] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_CardCount] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Rounding] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Finalize] @LegalEntityId, @FromDate, @ToDate;
    END;

    -- ---------------------------------------------------------------- Result set 1: DailyResult
    SELECT d.[EmployeeId], d.[WorkDate], d.[LegalEntityId], d.[OrgUnitId], d.[BranchId], d.[PeriodId], d.[PeriodStatus],
           d.[DailyPatternId], d.[ShiftId], d.[ShiftName], d.[DayType], d.[HolidayName],
           c.[FirstIn], c.[LastOut], c.[LogPairsJson],
           c.[RequiredMinutes], c.[RawLogMinutes], c.[WorkingMinutes], c.[NonOtMinutes],
           c.[PaidLeaveMinutes] + c.[UnpaidLeaveMinutes] + c.[SocialInsuranceLeaveMinutes] AS [LeaveMinutes],
           c.[PaidLeaveMinutes], c.[UnpaidLeaveMinutes], c.[SocialInsuranceLeaveMinutes], c.[MissionMinutes], c.[AbsentMinutes],
           c.[TotalMinutesForCardCount], c.[NightMinutes], c.[NightNonOtMinutes],
           c.[RealLateMinutes], c.[CalculatedLateMinutes], c.[RealEarlyMinutes], c.[CalculatedEarlyMinutes],
           c.[OtRealMinutes], c.[OtApprovedMinutes],
           c.[Ot1Minutes], c.[Ot2Minutes], c.[Ot3Minutes], c.[Ot4Minutes], c.[Ot5Minutes],
           c.[Ot6Minutes], c.[Ot7Minutes], c.[Ot8Minutes], c.[Ot9Minutes], c.[Ot10Minutes], c.[OtCompOffMinutes],
           c.[ShiftCardCount], c.[WorkingCardCount], c.[LeavePaidCardCount], c.[LeaveUnpaidCardCount], c.[LeaveSocialInsuranceCardCount],
           c.[MissionCardCount], c.[AbsentCardCount], c.[HolidayCardCount], c.[RecognizedCardCount],
           c.[CalculationStatus], c.[DebugNote], c.[HasOverlapConflict], c.[HasOutOfZoneLog]
    FROM #Day d
    JOIN #DayCalc c ON c.[EmployeeId] = d.[EmployeeId] AND c.[WorkDate] = d.[WorkDate]
    ORDER BY d.[WorkDate], d.[EmployeeId];

    -- ---------------------------------------------------------------- Result set 2: OtRequestResult
    SELECT o.[EmployeeId], o.[WorkDate], o.[OtRequestId], o.[Compensation], o.[PeriodSeq], o.[OtIndex], o.[RatePercent],
           o.[RawMinutes], o.[RealMinutes], o.[ApprovedMinutes]
    FROM #OtResult o
    ORDER BY o.[WorkDate], o.[EmployeeId], o.[PeriodSeq];

    -- ---------------------------------------------------------------- Result set debug
    IF @IsDebug = 1
    BEGIN
        SELECT lp.[EmployeeId], lp.[WorkDate], w.[MinIn], w.[MaxIn], w.[MinOut], w.[MaxOut], lp.[ActualIn], lp.[ActualOut],
               lp.[IsValid], lp.[IsSynthetic], lp.[PairStatus], lp.[HasOutOfZoneLog]
        FROM #LogPair lp
        LEFT JOIN #LogWindow w ON w.[EmployeeId] = lp.[EmployeeId] AND w.[WorkDate] = lp.[WorkDate]
        ORDER BY lp.[WorkDate], lp.[EmployeeId];                                                        -- LogPair

        SELECT c.[EmployeeId], c.[WorkDate], c.[PeriodSeq], p.[PStart], p.[PEnd], p.[IsWorking], p.[IsRequired], p.[UseForCardCount], p.[OtIndex],
               c.[PeriodMinutes], c.[WorkMinutes], c.[WorkNonOtMinutes], c.[WorkCardMinutes], c.[PaidMinutes], c.[SiMinutes], c.[UnpaidMinutes],
               c.[MissionMinutes], c.[AbsentMinutes], c.[RawLogMinutes], c.[NightMinutes], c.[NightNonOtMinutes], c.[LateMinutes], c.[EarlyMinutes],
               c.[IsBalanced], c.[BalanceDiff]
        FROM #PeriodCalc c
        JOIN #Period p ON p.[EmployeeId] = c.[EmployeeId] AND p.[WorkDate] = c.[WorkDate] AND p.[PeriodSeq] = c.[PeriodSeq]
        ORDER BY c.[WorkDate], c.[EmployeeId], c.[PeriodSeq];                                           -- PeriodCalculation

        SELECT x.[EmployeeId], x.[WorkDate], x.[LeaveRequestId], x.[Unit], x.[PayType], x.[LStart], x.[LEnd]
        FROM #LeaveInt x ORDER BY x.[WorkDate], x.[EmployeeId], x.[LStart];                             -- LeaveInterval

        SELECT x.[EmployeeId], x.[WorkDate], x.[MissionRequestId], x.[MStart], x.[MEnd]
        FROM #MissionInt x ORDER BY x.[WorkDate], x.[EmployeeId], x.[MStart];                           -- MissionInterval

        SELECT x.[EmployeeId], x.[WorkDate], x.[PeriodSeq], x.[OtRequestId], x.[Compensation], x.[FStart], x.[FEnd], x.[RawMinutes],
               x.[NightRawMinutes], x.[Bucket], x.[RatePercent]
        FROM #OtInt x ORDER BY x.[WorkDate], x.[EmployeeId], x.[PeriodSeq], x.[FStart];                 -- OtCalculation

        SELECT c.[EmployeeId], c.[WorkDate], d.[GeneralRuleId], d.[TheoryNonOtMinutes], c.[WorkMinutes], c.[WorkNonOtMinutes],
               c.[NonOtMinutes], c.[WorkingMinutes], c.[WorkCardMinutes], c.[GraceMinutes], c.[TotalMinutesForCardCount],
               c.[WorkingCardCountRaw], c.[WorkingCardCount]
        FROM #DayCalc c
        JOIN #Day d ON d.[EmployeeId] = c.[EmployeeId] AND d.[WorkDate] = c.[WorkDate]
        ORDER BY c.[WorkDate], c.[EmployeeId];                                                          -- RoundingResult

        SELECT s.[EmployeeId], s.[WorkDate], s.[PeriodSeq], s.[SegStart], s.[SegEnd], s.[SegMinutes], s.[SegType], s.[LeavePay],
               s.[HasPaid], s.[HasSI], s.[HasUnpaid], s.[HasMission], s.[HasInOut], s.[HasOt], s.[HasOverlapConflict], s.[NightMinutes]
        FROM #Seg s ORDER BY s.[WorkDate], s.[EmployeeId], s.[SegStart], s.[PeriodSeq];                 -- Timeline
    END;
END;
GO

PRINT '--- Migration 20261206_0177 completed ---';
GO
