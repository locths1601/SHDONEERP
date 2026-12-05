-- =========================================================================
-- MIGRATION: 20261205_0108_TaTimecardEngineSkeleton.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T11 "engine walking skeleton")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §2, §4; ADR-013 (docs/10_ADR.md)
--
-- ENGINE TÍNH CÔNG = 1 THỦ TỤC ĐIỀU PHỐI + 1 THỦ TỤC CHO MỖI PHASE (cấu trúc bắt buộc cho mọi ticket engine sau)
--
--   sp_Ta_Timecard_Calculate            thủ tục điều phối: kiểm tra đầu vào + phạm vi, TẠO MỌI BẢNG TẠM, gọi các phase
--                                       theo thứ tự dưới đây, trả các result set. Chỉ đọc: không ghi bảng thật,
--                                       không transaction, không NOLOCK, không SQL động, không CTE.
--   sp_Ta_Timecard_Calc_<Phase>         mỗi phase một thủ tục, cùng chữ ký (@LegalEntityId, @FromDate, @ToDate); đọc / ghi
--                                       các bảng tạm do thủ tục điều phối tạo (bảng tạm của thủ tục gọi nhìn thấy được
--                                       trong thủ tục con). Gọi ngoài thủ tục điều phối → không làm gì.
--
--   Thứ tự chạy                Bảng tạm ghi                       Trạng thái ở T11        Ticket sẽ phát hành lại
--   01 Context                 #Emp, #Day                         đủ                      T13 (miễn chấm công)
--   02 Periods                 #Period, #DayBound                 đủ                      —
--   03 Allowance               #Allow                             để trống (không miễn)   T12, T27
--   04 Leave                   #LeaveInt                          để trống                T20
--   05 Mission                 #MissionInt                        để trống                T23
--   06 Logs                    #LogWindow, #RawLog, #LogPair      vào đầu / ra cuối       T12, T13
--   07 OtIntervals             #OtInt                             để trống                T25
--   08 Timeline                #TimePoint, #Seg                   đủ (đọc cả 04/05/07)    —
--   09 Night                   #Seg.NightMinutes                  để 0                    T14
--   10 PeriodCalc              #PeriodCalc, #DayCalc (phút)       đủ                      —
--   11 LateEarly               #PeriodCalc, #DayCalc (trễ/sớm)    để 0                    T12
--   12 OtBuckets               #OtResult, #DayCalc (OT)           để 0                    T25
--   13 HolidayCard             #DayCalc.HolidayCardCount          để 0                    T15
--   14 CardCount               #DayCalc (công)                    chế độ tỷ lệ            T13
--   15 Rounding                #DayCalc (giờ làm sau làm tròn)    không làm tròn          T13
--   16 Finalize                #DayCalc (trạng thái, ghi chú)     đủ cho các cờ đã có     T12, T13
--
--   Ticket engine sau: phát hành lại (CREATE OR ALTER) ĐÚNG thủ tục phase của mình trong migration mới; không sửa file này.
--   Bảng tạm đã có sẵn mọi cột của thiết kế nên bình thường không phải đụng tới thủ tục điều phối.
--
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0098 (schema Ta_*), 0100/0101 (fn_Ta_CanSee, fn_Ta_ResolveSchedule),
--            0104 (kiểu bảng dbo.GuidList).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0108: TA timecard engine skeleton ---';
GO

-- =========================================================================
-- 01 Context — nhân viên, ngày, lịch đã resolve (#Emp, #Day)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Context]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#EmpInput') IS NULL OR OBJECT_ID(N'tempdb..#Emp') IS NULL OR OBJECT_ID(N'tempdb..#Day') IS NULL RETURN;

    IF EXISTS (SELECT 1 FROM #EmpInput)
        -- Danh sách chỉ định: nhân viên chưa xoá. Thuộc pháp nhân nào quyết định theo từng ngày ở #Day.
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

    INSERT #Day ([EmployeeId], [WorkDate], [LegalEntityId], [BranchId], [OrgUnitId], [PeriodId], [PeriodStatus], [ScheduleSource],
                 [DailyPatternId], [ShiftId], [ShiftName], [ResolvedDayType], [DayType], [HolidayName], [RequiredOneShift], [HasEmployment],
                 [ShiftCardCountShift], [TheoryNonOtMinutes], [LogRuleId], [LateEarlyRuleId], [GeneralRuleId], [OtScaleSetId],
                 [IsBeforeJoined], [IsAfterStopped], [IsEmployed], [IsHoliday], [IsRequiredDay], [CanBeAbsent], [HasPeriods], [OtDayType], [ContextStatus])
    SELECT e.[EmployeeId], r.[WorkDate], r.[LegalEntityId], r.[BranchId], r.[OrgUnitId], per.[Id], per.[Status], r.[Source],
           r.[DailyPatternId], r.[ShiftId], s.[Name], r.[DayType],
           ISNULL(r.[DayType], N'Workday'),            -- không có lịch → cột lưu NOT NULL dùng 'Workday' (A14)
           r.[HolidayName], r.[RequiredOneShift], r.[HasEmployment],
           ISNULL(s.[ShiftCardCount], 0), ISNULL(s.[TheoryNonOtMinutes], 0),
           -- Đổi ca theo ngày có thể thay từng quy tắc của ca
           COALESCE(o.[LogRuleId], s.[LogRuleId]), COALESCE(o.[LateEarlyRuleId], s.[LateEarlyRuleId]), COALESCE(o.[GeneralRuleId], s.[GeneralRuleId]),
           s.[OtScaleSetId],
           f.[IsBeforeJoined], f.[IsAfterStopped], f.[IsEmployed], f.[IsHoliday], f.[IsRequiredDay],
           CAST(CASE WHEN f.[IsEmployed] = 1 AND f.[IsRequiredDay] = 1 AND f.[IsHoliday] = 0 THEN 1 ELSE 0 END AS BIT),
           CAST(CASE WHEN f.[IsEmployed] = 1 AND r.[ShiftId] IS NOT NULL THEN 1 ELSE 0 END AS BIT),
           CASE WHEN f.[IsHoliday] = 1 THEN N'Holiday' WHEN f.[IsRequiredDay] = 0 THEN N'Weekend' ELSE N'Workday' END,
           CASE WHEN f.[IsBeforeJoined] = 1 THEN N'BeforeJoinedDate'
                WHEN f.[IsAfterStopped] = 1 THEN N'AfterStoppedDate'
                WHEN r.[Source] = N'None' OR r.[DailyPatternId] IS NULL THEN N'NoSchedule' END
    FROM #Emp e
    CROSS APPLY [dbo].[fn_Ta_ResolveSchedule](e.[EmployeeId], @FromDate, @ToDate) r
    LEFT JOIN [dbo].[Ta_Shifts] s ON s.[Id] = r.[ShiftId]
    LEFT JOIN [dbo].[Ta_DailyOverrides] o ON o.[Id] = r.[OverrideId]
    OUTER APPLY (SELECT TOP (1) p.[Id], p.[Status]
                 FROM [dbo].[Ta_TimecardPeriods] p
                 WHERE p.[LegalEntityId] = r.[LegalEntityId] AND r.[WorkDate] BETWEEN p.[FromDate] AND p.[ToDate]
                 ORDER BY p.[FromDate] DESC, p.[Id]) per
    CROSS APPLY (SELECT
            -- Có dòng hợp đồng nhưng ngày này không nằm trong hợp đồng nào: trước ngày vào làm / sau khi nghỉ (hoặc khoảng hở).
            CAST(CASE WHEN r.[HasEmployment] = 0 AND e.[HasEmploymentRows] = 1 AND r.[WorkDate] < e.[FirstStart] THEN 1 ELSE 0 END AS BIT) AS [IsBeforeJoined],
            CAST(CASE WHEN r.[HasEmployment] = 0 AND e.[HasEmploymentRows] = 1 AND r.[WorkDate] >= e.[FirstStart] THEN 1 ELSE 0 END AS BIT) AS [IsAfterStopped],
            -- Nhân viên chưa có dòng hợp đồng nào được coi là đang làm việc, như bảng phân ca (A18)
            CAST(CASE WHEN r.[HasEmployment] = 1 OR e.[HasEmploymentRows] = 0 THEN 1 ELSE 0 END AS BIT) AS [IsEmployed],
            CAST(CASE WHEN r.[DayType] = N'Holiday' THEN 1 ELSE 0 END AS BIT) AS [IsHoliday],
            CAST(CASE WHEN r.[ShiftId] IS NOT NULL AND r.[RequiredOneShift] = 1 THEN 1 ELSE 0 END AS BIT) AS [IsRequiredDay]) f
    WHERE r.[LegalEntityId] = @LegalEntityId;   -- chỉ những ngày nhân viên thuộc pháp nhân đang tính
    -- T13: #Day.IsExempt (ca hoặc hồ sơ chấm công miễn chấm công) còn để 0.
END;
GO

-- =========================================================================
-- 02 Periods — period của ca theo giờ thật và các mốc của ngày (#Period, #DayBound)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Periods]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Period') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL RETURN;

    -- Offset tính bằng phút từ 00:00 của ngày công, có thể vượt 1440 (ca qua đêm).
    INSERT #Period ([EmployeeId], [WorkDate], [PeriodSeq], [PStart], [PEnd], [PeriodMinutes], [IsWorking], [IsRequired], [UseForCardCount],
                    [OtIndex], [AutoApproveOt], [IsReqNonOt], [IsCardPeriod])
    SELECT d.[EmployeeId], d.[WorkDate], p.[Seq],
           DATEADD(MINUTE, p.[StartOffsetMinutes], CAST(d.[WorkDate] AS DATETIME2(0))),
           DATEADD(MINUTE, p.[EndOffsetMinutes], CAST(d.[WorkDate] AS DATETIME2(0))),
           p.[EndOffsetMinutes] - p.[StartOffsetMinutes],
           p.[IsWorking], p.[IsRequired], p.[UseForCardCount], p.[OtIndex], p.[AutoApproveOt],
           CAST(CASE WHEN p.[IsWorking] = 1 AND p.[IsRequired] = 1 AND p.[OtIndex] = 0 THEN 1 ELSE 0 END AS BIT),
           CAST(CASE WHEN p.[IsWorking] = 1 AND p.[UseForCardCount] = 1 AND p.[OtIndex] = 0 THEN 1 ELSE 0 END AS BIT)
    FROM #Day d
    JOIN [dbo].[Ta_ShiftPeriods] p ON p.[ShiftId] = d.[ShiftId]
    WHERE d.[HasPeriods] = 1;

    -- NonOtStart / NonOtEnd = "giờ ca" (không gồm period OT; ca chỉ có OT thì lấy mọi period) — cùng công thức với
    -- fn_Ta_ResolveSchedule (migration 0101). Cửa sổ log neo vào hai mốc này.
    INSERT #DayBound ([EmployeeId], [WorkDate], [ReqStart], [ReqEnd], [NonOtStart], [NonOtEnd], [ReqMinutes], [CardDenMinutes])
    SELECT p.[EmployeeId], p.[WorkDate],
           MIN(CASE WHEN p.[IsReqNonOt] = 1 THEN p.[PStart] END), MAX(CASE WHEN p.[IsReqNonOt] = 1 THEN p.[PEnd] END),
           ISNULL(MIN(CASE WHEN p.[OtIndex] = 0 THEN p.[PStart] END), MIN(p.[PStart])),
           ISNULL(MAX(CASE WHEN p.[OtIndex] = 0 THEN p.[PEnd] END), MAX(p.[PEnd])),
           SUM(CASE WHEN p.[IsReqNonOt] = 1 THEN p.[PeriodMinutes] ELSE 0 END),
           SUM(CASE WHEN p.[IsCardPeriod] = 1 THEN p.[PeriodMinutes] ELSE 0 END)
    FROM #Period p
    GROUP BY p.[EmployeeId], p.[WorkDate];
    -- T25: #DayBound.CenterOtStart / CenterOtEnd (period OT nằm trong giờ ca, vd. OT trưa) còn để NULL.
END;
GO

-- =========================================================================
-- 03 Allowance — ngưỡng miễn trễ / sớm của ngày (#Allow). T12 (quy tắc), T27 (đơn vào trễ / ra sớm).
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Allowance]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    -- T11: chưa làm. #Allow trống = không miễn phút nào; các phase sau đọc bằng LEFT JOIN + ISNULL(…, 0).
    RETURN;
END;
GO

-- =========================================================================
-- 04 Leave — khoảng nghỉ đã duyệt (#LeaveInt). T20.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Leave]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    -- T11: chưa làm. #LeaveInt trống = không có nghỉ; Timeline đã đọc bảng này.
    RETURN;
END;
GO

-- =========================================================================
-- 05 Mission — khoảng công tác đã duyệt (#MissionInt). T23.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Mission]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    -- T11: chưa làm. #MissionInt trống = không có công tác; Timeline đã đọc bảng này.
    RETURN;
END;
GO

-- =========================================================================
-- 06 Logs — cửa sổ log, log đang hiệu lực, cặp vào đầu / ra cuối (#LogWindow, #RawLog, #LogPair)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Logs]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL OR OBJECT_ID(N'tempdb..#LogWindow') IS NULL
       OR OBJECT_ID(N'tempdb..#RawLog') IS NULL OR OBJECT_ID(N'tempdb..#LogPair') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL RETURN;

    -- Một cửa sổ cho mỗi ngày có ca: vào quanh giờ vào ca, ra quanh giờ ra ca (giờ ca không gồm period OT).
    -- Ca không gắn quy tắc log → mặc định của bảng Ta_LogRules: 120 / 240 / 240 / 360 phút, có ghi chú (A31).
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

    -- Chỉ log đang hiệu lực (log đã hủy không bao giờ vào); giờ cắt về phút. Hai mốc cửa sổ đều tính cả đầu mút.
    -- Cửa sổ của hai ngày liền nhau có thể chồng nhau: một log khi đó thuộc cả hai ngày công (A26).
    INSERT #RawLog ([EmployeeId], [WorkDate], [T], [IsOutOfZone], [Source], [LogId])
    SELECT w.[EmployeeId], w.[WorkDate], t.[T], l.[IsOutOfZone], l.[Source], l.[Id]
    FROM #LogWindow w
    JOIN [dbo].[Ta_AttendanceLogs] l ON l.[EmployeeId] = w.[EmployeeId]
    CROSS APPLY (SELECT CAST(DATEADD(MINUTE, DATEDIFF(MINUTE, '20000101', l.[LogTime]), '20000101') AS DATETIME2(0)) AS [T]) t
    WHERE l.[Status] = N'Active'
      AND l.[LogTime] >= DATEADD(DAY, -1, CAST(@FromDate AS DATETIME2(0)))
      AND l.[LogTime] < DATEADD(DAY, 3, CAST(@ToDate AS DATETIME2(0)))
      AND ((t.[T] >= w.[MinIn] AND t.[T] <= w.[MaxIn]) OR (t.[T] >= w.[MinOut] AND t.[T] <= w.[MaxOut]));

    -- Vào = log SỚM nhất trong cửa sổ vào; ra = log MUỘN nhất trong cửa sổ ra và sau giờ vào.
    INSERT #LogPair ([EmployeeId], [WorkDate], [ActualIn], [ActualOut], [IsValid], [PairStatus])
    SELECT w.[EmployeeId], w.[WorkDate], i.[ActualIn], o.[ActualOut],
           CAST(CASE WHEN i.[ActualIn] IS NOT NULL AND o.[ActualOut] IS NOT NULL AND o.[ActualOut] > i.[ActualIn] THEN 1 ELSE 0 END AS BIT),
           CASE WHEN i.[ActualIn] IS NULL AND o.[ActualOut] IS NULL THEN N'MissingInOut'
                WHEN i.[ActualIn] IS NULL THEN N'MissingIn'
                WHEN o.[ActualOut] IS NULL THEN N'MissingOut' END
    FROM #LogWindow w
    OUTER APPLY (SELECT MIN(r.[T]) AS [ActualIn] FROM #RawLog r
                 WHERE r.[EmployeeId] = w.[EmployeeId] AND r.[WorkDate] = w.[WorkDate] AND r.[T] >= w.[MinIn] AND r.[T] <= w.[MaxIn]) i
    OUTER APPLY (SELECT MAX(r.[T]) AS [ActualOut] FROM #RawLog r
                 WHERE r.[EmployeeId] = w.[EmployeeId] AND r.[WorkDate] = w.[WorkDate] AND r.[T] >= w.[MinOut] AND r.[T] <= w.[MaxOut]
                   AND (i.[ActualIn] IS NULL OR r.[T] > i.[ActualIn])) o;

    -- Giờ vào / ra báo ra ngoài kể cả khi chỉ có một phía; cặp giả của ngày miễn chấm công (IsSynthetic) không báo.
    UPDATE dc
    SET [FirstIn] = lp.[ActualIn], [LastOut] = lp.[ActualOut],
        [LogPairsJson] = CASE WHEN lp.[ActualIn] IS NULL AND lp.[ActualOut] IS NULL THEN NULL
                              ELSE N'[{"in":' + ISNULL(N'"' + CONVERT(NVARCHAR(19), lp.[ActualIn], 126) + N'"', N'null')
                                   + N',"out":' + ISNULL(N'"' + CONVERT(NVARCHAR(19), lp.[ActualOut], 126) + N'"', N'null') + N'}]' END
    FROM #DayCalc dc
    JOIN #LogPair lp ON lp.[EmployeeId] = dc.[EmployeeId] AND lp.[WorkDate] = dc.[WorkDate]
    WHERE lp.[IsSynthetic] = 0;
    -- T12: #LogPair.HasOutOfZoneLog / #DayCalc.HasOutOfZoneLog (từ #RawLog.IsOutOfZone) còn để 0.
    -- T13: ngày miễn chấm công (#Day.IsExempt = 1) cần một cặp giả [NonOtStart, NonOtEnd] với IsSynthetic = 1.
END;
GO

-- =========================================================================
-- 07 OtIntervals — khoảng OT được duyệt ∩ log ∩ period (#OtInt). Chạy TRƯỚC Timeline (quyết định A1). T25.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_OtIntervals]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    -- T11: chưa làm. #OtInt trống = không có OT được duyệt → thời gian trong period OT không là giờ làm (A1).
    RETURN;
END;
GO

-- =========================================================================
-- 08 Timeline — cắt mỗi period thành các đoạn và phân loại (#TimePoint, #Seg)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Timeline]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Period') IS NULL OR OBJECT_ID(N'tempdb..#LogPair') IS NULL
       OR OBJECT_ID(N'tempdb..#TimePoint') IS NULL OR OBJECT_ID(N'tempdb..#Seg') IS NULL RETURN;

    -- Mốc thời gian của một period = hai đầu period + đầu mút (đã cắt vào trong period) của mọi khoảng giao với nó:
    -- cặp log hợp lệ, nghỉ, công tác, OT được duyệt. UNION loại mốc trùng.
    INSERT #TimePoint ([EmployeeId], [WorkDate], [PeriodSeq], [T])
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], p.[PStart] FROM #Period p
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], p.[PEnd] FROM #Period p
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], CASE WHEN x.[ActualIn] > p.[PStart] THEN x.[ActualIn] ELSE p.[PStart] END
    FROM #Period p JOIN #LogPair x ON x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate]
    WHERE x.[IsValid] = 1 AND x.[ActualIn] < p.[PEnd] AND x.[ActualOut] > p.[PStart]
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], CASE WHEN x.[ActualOut] < p.[PEnd] THEN x.[ActualOut] ELSE p.[PEnd] END
    FROM #Period p JOIN #LogPair x ON x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate]
    WHERE x.[IsValid] = 1 AND x.[ActualIn] < p.[PEnd] AND x.[ActualOut] > p.[PStart]
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], CASE WHEN x.[LStart] > p.[PStart] THEN x.[LStart] ELSE p.[PStart] END
    FROM #Period p JOIN #LeaveInt x ON x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate]
    WHERE x.[LStart] < p.[PEnd] AND x.[LEnd] > p.[PStart]
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], CASE WHEN x.[LEnd] < p.[PEnd] THEN x.[LEnd] ELSE p.[PEnd] END
    FROM #Period p JOIN #LeaveInt x ON x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate]
    WHERE x.[LStart] < p.[PEnd] AND x.[LEnd] > p.[PStart]
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], CASE WHEN x.[MStart] > p.[PStart] THEN x.[MStart] ELSE p.[PStart] END
    FROM #Period p JOIN #MissionInt x ON x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate]
    WHERE x.[MStart] < p.[PEnd] AND x.[MEnd] > p.[PStart]
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], CASE WHEN x.[MEnd] < p.[PEnd] THEN x.[MEnd] ELSE p.[PEnd] END
    FROM #Period p JOIN #MissionInt x ON x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate]
    WHERE x.[MStart] < p.[PEnd] AND x.[MEnd] > p.[PStart]
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], CASE WHEN x.[FStart] > p.[PStart] THEN x.[FStart] ELSE p.[PStart] END
    FROM #Period p JOIN #OtInt x ON x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate] AND x.[PeriodSeq] = p.[PeriodSeq]
    WHERE x.[FStart] < p.[PEnd] AND x.[FEnd] > p.[PStart]
    UNION
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], CASE WHEN x.[FEnd] < p.[PEnd] THEN x.[FEnd] ELSE p.[PEnd] END
    FROM #Period p JOIN #OtInt x ON x.[EmployeeId] = p.[EmployeeId] AND x.[WorkDate] = p.[WorkDate] AND x.[PeriodSeq] = p.[PeriodSeq]
    WHERE x.[FStart] < p.[PEnd] AND x.[FEnd] > p.[PStart];

    -- LEAD() một lần: mỗi mốc nối với mốc kế tiếp của cùng period thành một đoạn.
    SELECT tp.[EmployeeId], tp.[WorkDate], tp.[PeriodSeq], tp.[T] AS [SegStart],
           LEAD(tp.[T]) OVER (PARTITION BY tp.[EmployeeId], tp.[WorkDate], tp.[PeriodSeq] ORDER BY tp.[T]) AS [SegEnd]
    INTO #TimePointNext
    FROM #TimePoint tp;

    INSERT #Seg ([EmployeeId], [WorkDate], [PeriodSeq], [SegStart], [SegEnd], [SegMinutes], [HasPaid], [HasSI], [HasUnpaid], [HasMission], [HasInOut], [HasOt])
    SELECT n.[EmployeeId], n.[WorkDate], n.[PeriodSeq], n.[SegStart], n.[SegEnd], DATEDIFF(MINUTE, n.[SegStart], n.[SegEnd]),
           -- Nghỉ và công tác chỉ phủ period bắt buộc không phải OT (D12)
           CASE WHEN p.[IsReqNonOt] = 1 AND EXISTS (SELECT 1 FROM #LeaveInt x WHERE x.[EmployeeId] = n.[EmployeeId] AND x.[WorkDate] = n.[WorkDate]
                    AND x.[PayType] = N'Paid' AND x.[LStart] < n.[SegEnd] AND x.[LEnd] > n.[SegStart]) THEN 1 ELSE 0 END,
           CASE WHEN p.[IsReqNonOt] = 1 AND EXISTS (SELECT 1 FROM #LeaveInt x WHERE x.[EmployeeId] = n.[EmployeeId] AND x.[WorkDate] = n.[WorkDate]
                    AND x.[PayType] = N'SocialInsurance' AND x.[LStart] < n.[SegEnd] AND x.[LEnd] > n.[SegStart]) THEN 1 ELSE 0 END,
           CASE WHEN p.[IsReqNonOt] = 1 AND EXISTS (SELECT 1 FROM #LeaveInt x WHERE x.[EmployeeId] = n.[EmployeeId] AND x.[WorkDate] = n.[WorkDate]
                    AND x.[PayType] = N'Unpaid' AND x.[LStart] < n.[SegEnd] AND x.[LEnd] > n.[SegStart]) THEN 1 ELSE 0 END,
           CASE WHEN p.[IsReqNonOt] = 1 AND EXISTS (SELECT 1 FROM #MissionInt x WHERE x.[EmployeeId] = n.[EmployeeId] AND x.[WorkDate] = n.[WorkDate]
                    AND x.[MStart] < n.[SegEnd] AND x.[MEnd] > n.[SegStart]) THEN 1 ELSE 0 END,
           -- Trong giờ có mặt: cặp log hợp lệ bao trọn đoạn (period nào cũng xét, kể cả nghỉ giữa ca và OT)
           CASE WHEN lp.[IsValid] = 1 AND lp.[ActualIn] <= n.[SegStart] AND lp.[ActualOut] >= n.[SegEnd] THEN 1 ELSE 0 END,
           CASE WHEN EXISTS (SELECT 1 FROM #OtInt x WHERE x.[EmployeeId] = n.[EmployeeId] AND x.[WorkDate] = n.[WorkDate] AND x.[PeriodSeq] = n.[PeriodSeq]
                    AND x.[FStart] <= n.[SegStart] AND x.[FEnd] >= n.[SegEnd]) THEN 1 ELSE 0 END
    FROM #TimePointNext n
    JOIN #Period p ON p.[EmployeeId] = n.[EmployeeId] AND p.[WorkDate] = n.[WorkDate] AND p.[PeriodSeq] = n.[PeriodSeq]
    LEFT JOIN #LogPair lp ON lp.[EmployeeId] = n.[EmployeeId] AND lp.[WorkDate] = n.[WorkDate]
    WHERE n.[SegEnd] > n.[SegStart];

    -- Phân loại, điều kiện khớp đầu tiên thắng: Nghỉ giữa ca > Nghỉ phép > Công tác > Làm việc > Vắng > Ngoài giờ bắt buộc.
    UPDATE s
    SET [SegType] = CASE
            WHEN p.[IsWorking] = 0 THEN N'Break'
            WHEN s.[HasPaid] = 1 OR s.[HasSI] = 1 OR s.[HasUnpaid] = 1 THEN N'Leave'
            WHEN s.[HasMission] = 1 THEN N'Mission'
            -- Quyết định A1 (2026-12-05): trong period OT, có mặt mà KHÔNG có OT được duyệt thì không phải giờ làm.
            WHEN p.[OtIndex] > 0 THEN CASE WHEN s.[HasInOut] = 1 AND s.[HasOt] = 1 THEN N'Working' ELSE N'Outside' END
            WHEN s.[HasInOut] = 1 THEN N'Working'
            WHEN p.[IsReqNonOt] = 1 AND d.[CanBeAbsent] = 1 THEN N'Absent'
            ELSE N'Outside' END,
        -- Nhiều loại nghỉ cùng phủ một đoạn: Có lương > BHXH > Không lương (A23), và bật cờ chồng lấn.
        [LeavePay] = CASE WHEN p.[IsWorking] = 0 THEN NULL
                          WHEN s.[HasPaid] = 1 THEN N'Paid' WHEN s.[HasSI] = 1 THEN N'SocialInsurance' WHEN s.[HasUnpaid] = 1 THEN N'Unpaid' END,
        [HasOverlapConflict] = CASE WHEN p.[IsWorking] = 1
                                         AND CAST(s.[HasPaid] AS INT) + CAST(s.[HasSI] AS INT) + CAST(s.[HasUnpaid] AS INT) >= 2 THEN 1 ELSE 0 END
    FROM #Seg s
    JOIN #Period p ON p.[EmployeeId] = s.[EmployeeId] AND p.[WorkDate] = s.[WorkDate] AND p.[PeriodSeq] = s.[PeriodSeq]
    JOIN #Day d ON d.[EmployeeId] = s.[EmployeeId] AND d.[WorkDate] = s.[WorkDate];
END;
GO

-- =========================================================================
-- 09 Night — phút đêm của từng đoạn làm việc (#Seg.NightMinutes). T14.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Night]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    -- T11: chưa làm. #Seg.NightMinutes = 0; khung giờ đêm (#Day.NightStartMin / NightEndMin) đang là mặc định 22:00–06:00.
    RETURN;
END;
GO

-- =========================================================================
-- 10 PeriodCalc — cộng theo period, kiểm tra cân đối, cộng theo ngày (#PeriodCalc, #DayCalc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_PeriodCalc]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Period') IS NULL OR OBJECT_ID(N'tempdb..#Seg') IS NULL
       OR OBJECT_ID(N'tempdb..#PeriodCalc') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL RETURN;

    INSERT #PeriodCalc ([EmployeeId], [WorkDate], [PeriodSeq], [PeriodMinutes], [WorkMinutes], [WorkNonOtMinutes], [WorkCardMinutes],
                        [PaidMinutes], [SiMinutes], [UnpaidMinutes], [MissionMinutes], [AbsentMinutes], [AbsentCardMinutes], [RawLogMinutes],
                        [NightMinutes], [NightNonOtMinutes], [HasOverlapConflict])
    SELECT p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], p.[PeriodMinutes],
           SUM(CASE WHEN s.[SegType] = N'Working' THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Working' AND p.[OtIndex] = 0 THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Working' AND p.[IsCardPeriod] = 1 THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Leave' AND s.[LeavePay] = N'Paid' THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Leave' AND s.[LeavePay] = N'SocialInsurance' THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Leave' AND s.[LeavePay] = N'Unpaid' THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Mission' THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Absent' THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Absent' AND p.[IsCardPeriod] = 1 THEN s.[SegMinutes] ELSE 0 END),
           -- Phút log thô: mọi đoạn nằm trong cặp log hợp lệ, kể cả nghỉ giữa ca và period OT
           SUM(CASE WHEN s.[HasInOut] = 1 THEN s.[SegMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Working' THEN s.[NightMinutes] ELSE 0 END),
           SUM(CASE WHEN s.[SegType] = N'Working' AND p.[OtIndex] = 0 THEN s.[NightMinutes] ELSE 0 END),
           MAX(CAST(s.[HasOverlapConflict] AS INT))
    FROM #Period p
    JOIN #Seg s ON s.[EmployeeId] = p.[EmployeeId] AND s.[WorkDate] = p.[WorkDate] AND s.[PeriodSeq] = p.[PeriodSeq]
    GROUP BY p.[EmployeeId], p.[WorkDate], p.[PeriodSeq], p.[PeriodMinutes], p.[OtIndex], p.[IsCardPeriod];

    -- Bất biến: trên ngày phải đi làm, mỗi period bắt buộc = Nghỉ + Công tác + Làm + Vắng. Lệch → InvalidPeriodBalance.
    UPDATE c
    SET [IsBalanced] = 0,
        [BalanceDiff] = c.[PeriodMinutes] - (c.[PaidMinutes] + c.[SiMinutes] + c.[UnpaidMinutes] + c.[MissionMinutes] + c.[WorkMinutes] + c.[AbsentMinutes])
    FROM #PeriodCalc c
    JOIN #Period p ON p.[EmployeeId] = c.[EmployeeId] AND p.[WorkDate] = c.[WorkDate] AND p.[PeriodSeq] = c.[PeriodSeq]
    JOIN #Day d ON d.[EmployeeId] = c.[EmployeeId] AND d.[WorkDate] = c.[WorkDate]
    WHERE d.[CanBeAbsent] = 1 AND p.[IsReqNonOt] = 1
      AND c.[PeriodMinutes] <> c.[PaidMinutes] + c.[SiMinutes] + c.[UnpaidMinutes] + c.[MissionMinutes] + c.[WorkMinutes] + c.[AbsentMinutes];

    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT c.[EmployeeId], c.[WorkDate], CONCAT(N'InvalidPeriodBalance(period ', c.[PeriodSeq], N', diff ', c.[BalanceDiff], N')')
    FROM #PeriodCalc c WHERE c.[IsBalanced] = 0;

    UPDATE dc
    SET [RawLogMinutes] = a.[RawLog], [WorkMinutes] = a.[Work], [WorkNonOtMinutes] = a.[WorkNonOt], [WorkCardMinutes] = a.[WorkCard],
        [PaidLeaveMinutes] = a.[Paid], [SocialInsuranceLeaveMinutes] = a.[Si], [UnpaidLeaveMinutes] = a.[Unpaid],
        [MissionMinutes] = a.[Mission], [AbsentMinutes] = a.[Absent], [AbsentCardMinutes] = a.[AbsentCard],
        [NightMinutes] = a.[Night], [NightNonOtMinutes] = a.[NightNonOt],
        [IsInvalidBalance] = a.[IsInvalid], [HasOverlapConflict] = a.[HasConflict]
    FROM #DayCalc dc
    JOIN (SELECT c.[EmployeeId], c.[WorkDate],
                 SUM(c.[RawLogMinutes]) AS [RawLog], SUM(c.[WorkMinutes]) AS [Work], SUM(c.[WorkNonOtMinutes]) AS [WorkNonOt],
                 SUM(c.[WorkCardMinutes]) AS [WorkCard], SUM(c.[PaidMinutes]) AS [Paid], SUM(c.[SiMinutes]) AS [Si], SUM(c.[UnpaidMinutes]) AS [Unpaid],
                 SUM(c.[MissionMinutes]) AS [Mission], SUM(c.[AbsentMinutes]) AS [Absent], SUM(c.[AbsentCardMinutes]) AS [AbsentCard],
                 SUM(c.[NightMinutes]) AS [Night], SUM(c.[NightNonOtMinutes]) AS [NightNonOt],
                 MAX(1 - CAST(c.[IsBalanced] AS INT)) AS [IsInvalid], MAX(CAST(c.[HasOverlapConflict] AS INT)) AS [HasConflict]
          FROM #PeriodCalc c GROUP BY c.[EmployeeId], c.[WorkDate]) a
      ON a.[EmployeeId] = dc.[EmployeeId] AND a.[WorkDate] = dc.[WorkDate];

    -- Phút bắt buộc của ngày: chỉ ngày bắt buộc đi làm (kể cả ngày lễ) mới có (A13).
    UPDATE dc
    SET [RequiredMinutes] = b.[ReqMinutes]
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    JOIN #DayBound b ON b.[EmployeeId] = dc.[EmployeeId] AND b.[WorkDate] = dc.[WorkDate]
    WHERE d.[IsRequiredDay] = 1;
END;
GO

-- =========================================================================
-- 11 LateEarly — trễ / sớm thực tế và sau miễn trừ, phút được châm chước (#PeriodCalc, #DayCalc). T12.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_LateEarly]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    -- T11: chưa làm. RealLate / CalculatedLate / RealEarly / CalculatedEarly / GraceMinutes của #DayCalc = 0.
    RETURN;
END;
GO

-- =========================================================================
-- 12 OtBuckets — làm tròn OT theo block, ngưỡng tối thiểu, chia mức OT (#OtResult, #DayCalc). T25.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_OtBuckets]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    -- T11: chưa làm. Mọi cột OT của #DayCalc = 0; #OtResult (result set 2) trống.
    RETURN;
END;
GO

-- =========================================================================
-- 13 HolidayCard — công lễ (#DayCalc.HolidayCardCount). Chạy trước CardCount vì công hưởng cộng cả công lễ. T15.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_HolidayCard]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    -- T11: chưa làm. HolidayCardCount = 0 (ngày lễ có ca đã không bị tính vắng: #Day.CanBeAbsent = 0).
    RETURN;
END;
GO

-- =========================================================================
-- 14 CardCount — quy công của ngày (#DayCalc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_CardCount]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL RETURN;

    -- Công của ca: chỉ ngày bắt buộc đi làm của người đang có hợp đồng (kể cả ngày lễ) (A13).
    UPDATE dc
    SET [ShiftCardCount] = d.[ShiftCardCountShift]
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    WHERE d.[IsRequiredDay] = 1 AND d.[IsEmployed] = 1;

    -- Công thường chỉ có trên ngày có thể vắng (bắt buộc đi làm, không phải lễ, đang có hợp đồng).
    -- Mẫu số = phút của các period dùng để quy công; tử số công làm = phút làm trên các period đó + phút được châm chước.
    -- T11: chỉ chế độ TỶ LỆ, làm tròn 3 số lẻ của cột. T13: chế độ của quy tắc chung (HalfStep / Threshold / PresenceFixed),
    -- số lẻ và công thức làm tròn của quy tắc, CardCountIfMissingLog (T12).
    UPDATE dc
    SET [TotalMinutesForCardCount] = dc.[WorkCardMinutes] + dc.[GraceMinutes],
        [WorkingCardCountRaw] = k.[Working0],
        [WorkingCardCount] = CASE WHEN ROUND(k.[Working0], 3) > d.[ShiftCardCountShift] THEN d.[ShiftCardCountShift]
                                  WHEN k.[Working0] < 0 THEN 0 ELSE ROUND(k.[Working0], 3) END,
        [LeavePaidCardCount] = CASE WHEN b.[CardDenMinutes] > 0 THEN ROUND(dc.[PaidLeaveMinutes] * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END,
        [LeaveSocialInsuranceCardCount] = CASE WHEN b.[CardDenMinutes] > 0 THEN ROUND(dc.[SocialInsuranceLeaveMinutes] * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END,
        [LeaveUnpaidCardCount] = CASE WHEN b.[CardDenMinutes] > 0 THEN ROUND(dc.[UnpaidLeaveMinutes] * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END,
        [MissionCardCount] = CASE WHEN b.[CardDenMinutes] > 0 THEN ROUND(dc.[MissionMinutes] * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END,
        [AbsentCardCount] = CASE WHEN b.[CardDenMinutes] > 0 AND dc.[AbsentMinutes] > dc.[GraceMinutes]
                                 THEN ROUND((dc.[AbsentMinutes] - dc.[GraceMinutes]) * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    JOIN #DayBound b ON b.[EmployeeId] = dc.[EmployeeId] AND b.[WorkDate] = dc.[WorkDate]
    CROSS APPLY (SELECT CASE WHEN b.[CardDenMinutes] > 0
                             THEN CAST(dc.[WorkCardMinutes] + dc.[GraceMinutes] AS DECIMAL(18, 6)) * d.[ShiftCardCountShift] / b.[CardDenMinutes]
                             ELSE 0 END AS [Working0]) k
    WHERE d.[CanBeAbsent] = 1;

    -- Công hưởng lương của ngày = công làm + nghỉ có lương + công tác + công lễ (nghỉ không lương và BHXH không tính, D10).
    UPDATE dc
    SET [RecognizedCardCount] = dc.[WorkingCardCount] + dc.[LeavePaidCardCount] + dc.[MissionCardCount] + dc.[HolidayCardCount]
    FROM #DayCalc dc;
END;
GO

-- =========================================================================
-- 15 Rounding — giờ làm sau làm tròn (#DayCalc.NonOtMinutes, WorkingMinutes). T13.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Rounding]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#DayCalc') IS NULL RETURN;

    -- T11: chưa làm tròn theo quy tắc chung (WorkingRoundingMinutes / Formula, chặn ở giờ lý thuyết của ca).
    -- Giờ làm = giờ làm trên period thường + giờ làm ngoài period thường (period OT có OT được duyệt).
    UPDATE dc
    SET [NonOtMinutes] = dc.[WorkNonOtMinutes],
        [WorkingMinutes] = dc.[WorkNonOtMinutes] + CASE WHEN dc.[WorkMinutes] > dc.[WorkNonOtMinutes] THEN dc.[WorkMinutes] - dc.[WorkNonOtMinutes] ELSE 0 END
    FROM #DayCalc dc;
END;
GO

-- =========================================================================
-- 16 Finalize — trạng thái tính và ghi chú của ngày (#DayCalc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Finalize]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL OR OBJECT_ID(N'tempdb..#LogPair') IS NULL RETURN;

    -- Trạng thái: điều kiện đầu tiên đúng thắng. Chỉ thiếu MỘT phía log mới báo MissingIn / MissingOut;
    -- ngày không có log nào giữ NULL (phút vắng đã nói lên điều đó).
    -- T12 thêm NeedsExplanation (có log ngoài vùng) sau MissingOut; T13 thêm Exempt sau cùng.
    UPDATE dc
    SET [CalculationStatus] = COALESCE(d.[ContextStatus],
            CASE WHEN dc.[IsInvalidBalance] = 1 THEN N'InvalidPeriodBalance'
                 WHEN lp.[IsSynthetic] = 0 AND lp.[PairStatus] IN (N'MissingIn', N'MissingOut') THEN lp.[PairStatus] END)
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    LEFT JOIN #LogPair lp ON lp.[EmployeeId] = dc.[EmployeeId] AND lp.[WorkDate] = dc.[WorkDate];

    UPDATE dc
    SET [DebugNote] = LEFT(n.[Notes], 1000)
    FROM #DayCalc dc
    JOIN (SELECT x.[EmployeeId], x.[WorkDate], STRING_AGG(x.[Note], N'; ') AS [Notes]
          FROM (SELECT DISTINCT [EmployeeId], [WorkDate], [Note] FROM #DayNote) x
          GROUP BY x.[EmployeeId], x.[WorkDate]) n
      ON n.[EmployeeId] = dc.[EmployeeId] AND n.[WorkDate] = dc.[WorkDate];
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

        EXEC [dbo].[sp_Ta_Timecard_Calc_Context] @LegalEntityId, @FromDate, @ToDate;
        INSERT #DayCalc ([EmployeeId], [WorkDate]) SELECT d.[EmployeeId], d.[WorkDate] FROM #Day d;

        EXEC [dbo].[sp_Ta_Timecard_Calc_Periods] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Allowance] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Leave] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Mission] @LegalEntityId, @FromDate, @ToDate;
        EXEC [dbo].[sp_Ta_Timecard_Calc_Logs] @LegalEntityId, @FromDate, @ToDate;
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

PRINT '--- Migration 20261205_0108 completed ---';
GO
