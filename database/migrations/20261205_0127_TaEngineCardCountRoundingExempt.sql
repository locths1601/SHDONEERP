-- =========================================================================
-- MIGRATION: 20261205_0127_TaEngineCardCountRoundingExempt.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T13 "engine: chế độ quy công, làm tròn, miễn chấm công")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.1, §3.1.1, §4.1 (CardCount, Rounding); docs/wiki/ta-business-decisions.md (A7)
--
-- Phát hành lại (CREATE OR ALTER) ĐÚNG các thủ tục phase của ticket này; thủ tục điều phối sp_Ta_Timecard_Calculate và
-- các bảng tạm của migration 0108 giữ nguyên. Thân Logs / CardCount / Finalize lấy từ migration 0119 (T12), Context và
-- Rounding lấy từ 0108 (T11).
--
--   01 Context     thêm: #Day.IsExempt = ca của ngày hoặc hồ sơ chấm công của nhân viên miễn chấm công.
--   06 Logs        thêm: ngày miễn chấm công có thể vắng nhận một cặp giả phủ đúng giờ ca (IsSynthetic = 1); không đọc log.
--   14 CardCount   thêm: chế độ HalfStep / Threshold / PresenceFixed, làm tròn nửa công, công vắng của các chế độ ngoài Ratio.
--   15 Rounding    làm tròn giờ làm thường theo WorkingRoundingMinutes / WorkingRoundingFormula, chặn ở giờ lý thuyết của ca;
--                  phút log thô của ngày miễn chấm công = 0.
--   16 Finalize    thêm trạng thái Exempt (sau cùng).
--
-- Mặc định đang áp, chờ PO xác nhận (thiết kế engine): A8 (ngữ nghĩa các chế độ), A15 (miễn chấm công), A22 (HalfStep =
-- Ratio + nửa công), A25 (dòng nào được làm tròn), A28 (TotalMinutesForCardCount = phút quy công + phút châm chước).
--
-- Phụ thuộc: 0098 (schema Ta_*), 0108 (thủ tục điều phối + bảng tạm), 0119 (thân phase của T12).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Chỉ đọc: không transaction, không NOLOCK, không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0127: TA engine — card-count modes, rounding, exemption ---';
GO

-- =========================================================================
-- 01 Context — nhân viên và ngữ cảnh từng ngày, cờ miễn chấm công (#Emp, #Day)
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

    -- Miễn chấm công (thiết kế engine A15 — TBD, đang áp mặc định): ca của ngày HOẶC hồ sơ chấm công của nhân viên bật
    -- IsAttendanceExempt. Hồ sơ chấm công mỗi nhân viên một dòng, không có ngày hiệu lực: áp cho mọi ngày trong khoảng tính.
    UPDATE d
    SET [IsExempt] = 1
    FROM #Day d
    WHERE EXISTS (SELECT 1 FROM [dbo].[Ta_Shifts] s WHERE s.[Id] = d.[ShiftId] AND s.[IsAttendanceExempt] = 1)
       OR EXISTS (SELECT 1 FROM [dbo].[Ta_EmployeeTimeProfiles] tp WHERE tp.[EmployeeId] = d.[EmployeeId] AND tp.[IsAttendanceExempt] = 1);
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
       OR OBJECT_ID(N'tempdb..#RawLog') IS NULL OR OBJECT_ID(N'tempdb..#LogPair') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL RETURN;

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
-- 14 CardCount — quy công của ngày theo chế độ của quy tắc chung (#DayCalc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_CardCount]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL
       OR OBJECT_ID(N'tempdb..#LogPair') IS NULL RETURN;

    -- Công của ca: chỉ ngày bắt buộc đi làm của người đang có hợp đồng (kể cả ngày lễ) (A13).
    UPDATE dc
    SET [ShiftCardCount] = d.[ShiftCardCountShift]
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    WHERE d.[IsRequiredDay] = 1 AND d.[IsEmployed] = 1;

    -- Công thường chỉ có trên ngày có thể vắng (bắt buộc đi làm, không phải lễ, đang có hợp đồng).
    -- Mẫu số (Den) = phút của các period dùng để quy công; W = phút làm trên các period đó + phút được châm chước
    -- (= TotalMinutesForCardCount, A28). Công nghỉ / công tác luôn theo tỷ lệ phút, 3 số lẻ.
    --
    -- Công làm thô theo chế độ của quy tắc chung (thiết kế engine A8, A22 — TBD, đang áp mặc định; không có quy tắc → Ratio, A31):
    --   Ratio, HalfStep  W / Den × công của ca. HalfStep = Ratio + bắt buộc làm tròn nửa công.
    --   Threshold        công (tuyệt đối) của bậc CAO NHẤT có minMinutes <= W trong CardCountThresholdsJson
    --                    ([{"minMinutes":…,"cardCount":…}]); không đạt bậc nào, hoặc ca không có period quy công → 0.
    --   PresenceFixed    có cặp vào / ra hợp lệ VÀ có phút làm trên period thường → đủ công của ca (trừ công nghỉ / công tác);
    --                    ngược lại 0. Không cần period quy công.
    --   Thiếu MỘT phía log (quyết định A7): quy tắc có CardCountIfMissingLog > 0, ngày chỉ có vào HOẶC chỉ có ra và công
    --                    thô = 0 → công làm = giá trị đó; phút vẫn là phút vắng. Không có log nào thì KHÔNG áp dụng.
    -- Làm tròn (0 = lên, 1 = gần nhất, 2 = xuống; không có quy tắc → 3 số lẻ, gần nhất):
    --   C1 = làm tròn tới CardCountDecimals số lẻ theo CardCountRoundingFormula;
    --   C2 = nếu HalfCardCountRounding = 1 hoặc chế độ HalfStep: làm tròn C1 tới bội của 0,5 theo cùng công thức.
    -- Chặn: mọi chế độ nằm trong [0, công của ca]; ngoài chế độ Ratio (và khi cho công thiếu log) trần là
    --   công của ca − công nghỉ / công tác, để tổng công của ngày không vượt công của ca.
    -- Công vắng: Ratio thuần (không nửa công, không cho công thiếu log) giữ công thức cũ (phút vắng − châm chước) / Den;
    --   các trường hợp còn lại = phần còn lại của công ca, không âm.
    UPDATE dc
    SET [TotalMinutesForCardCount] = r.[W],
        [WorkingCardCountRaw] = k.[Working0],
        [WorkingCardCount] = w.[Working],
        [LeavePaidCardCount] = o.[LeavePaid],
        [LeaveSocialInsuranceCardCount] = o.[LeaveSi],
        [LeaveUnpaidCardCount] = o.[LeaveUnpaid],
        [MissionCardCount] = o.[Mission],
        [AbsentCardCount] = CASE WHEN m.[IsPlainRatio] = 1 AND m.[HasMissingLogCredit] = 0
                                 THEN CASE WHEN b.[CardDenMinutes] > 0 AND dc.[AbsentMinutes] > dc.[GraceMinutes]
                                           THEN ROUND((dc.[AbsentMinutes] - dc.[GraceMinutes]) * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END
                                 WHEN d.[ShiftCardCountShift] - w.[Working] - o.[Others] > 0
                                 THEN d.[ShiftCardCountShift] - w.[Working] - o.[Others] ELSE 0 END
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    JOIN #DayBound b ON b.[EmployeeId] = dc.[EmployeeId] AND b.[WorkDate] = dc.[WorkDate]
    LEFT JOIN [dbo].[Ta_GeneralRules] g ON g.[Id] = d.[GeneralRuleId]
    LEFT JOIN #LogPair lp ON lp.[EmployeeId] = dc.[EmployeeId] AND lp.[WorkDate] = dc.[WorkDate]
    CROSS APPLY (SELECT
            CAST(CASE WHEN b.[CardDenMinutes] > 0 THEN ROUND(dc.[PaidLeaveMinutes] * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END AS DECIMAL(6, 3)) AS [LeavePaid],
            CAST(CASE WHEN b.[CardDenMinutes] > 0 THEN ROUND(dc.[SocialInsuranceLeaveMinutes] * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END AS DECIMAL(6, 3)) AS [LeaveSi],
            CAST(CASE WHEN b.[CardDenMinutes] > 0 THEN ROUND(dc.[UnpaidLeaveMinutes] * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END AS DECIMAL(6, 3)) AS [LeaveUnpaid],
            CAST(CASE WHEN b.[CardDenMinutes] > 0 THEN ROUND(dc.[MissionMinutes] * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END AS DECIMAL(6, 3)) AS [Mission]) o0
    CROSS APPLY (SELECT o0.[LeavePaid], o0.[LeaveSi], o0.[LeaveUnpaid], o0.[Mission],
                        o0.[LeavePaid] + o0.[LeaveSi] + o0.[LeaveUnpaid] + o0.[Mission] AS [Others]) o
    CROSS APPLY (SELECT ISNULL(g.[CardCountMode], N'Ratio') AS [Mode],
                        dc.[WorkCardMinutes] + dc.[GraceMinutes] AS [W],
                        ISNULL(g.[CardCountDecimals], 3) AS [Decimals],
                        ISNULL(g.[CardCountRoundingFormula], 1) AS [Formula],
                        CAST(CASE WHEN g.[HalfCardCountRounding] = 1 OR g.[CardCountMode] = N'HalfStep' THEN 1 ELSE 0 END AS BIT) AS [IsHalfStep]) r
    -- Bậc cao nhất đạt được của bảng ngưỡng (chỉ chế độ Threshold). JSON hỏng đã bị CHECK của bảng chặn; ISJSON để chắc chắn.
    OUTER APPLY (SELECT TOP (1) t.[cardCount] AS [TierCard]
                 FROM OPENJSON(CASE WHEN r.[Mode] = N'Threshold' AND ISJSON(g.[CardCountThresholdsJson]) = 1 THEN g.[CardCountThresholdsJson] ELSE N'[]' END)
                      WITH ([minMinutes] INT N'$.minMinutes', [cardCount] DECIMAL(6, 3) N'$.cardCount') t
                 WHERE t.[minMinutes] <= r.[W] AND t.[cardCount] IS NOT NULL
                 ORDER BY t.[minMinutes] DESC, t.[cardCount] DESC) th
    CROSS APPLY (SELECT CAST(CASE
                            WHEN r.[Mode] = N'PresenceFixed'
                            THEN CASE WHEN lp.[IsValid] = 1 AND dc.[WorkNonOtMinutes] > 0 THEN d.[ShiftCardCountShift] - o.[Others] ELSE 0 END
                            WHEN b.[CardDenMinutes] <= 0 THEN 0
                            WHEN r.[Mode] = N'Threshold' THEN ISNULL(th.[TierCard], 0)
                            ELSE CAST(r.[W] AS DECIMAL(18, 6)) * d.[ShiftCardCountShift] / b.[CardDenMinutes] END AS DECIMAL(18, 6)) AS [Working0]) k
    CROSS APPLY (SELECT CAST(CASE WHEN g.[CardCountIfMissingLog] > 0 AND k.[Working0] <= 0
                                       AND lp.[IsSynthetic] = 0 AND lp.[PairStatus] IN (N'MissingIn', N'MissingOut') THEN 1 ELSE 0 END AS BIT) AS [HasMissingLogCredit],
                        CAST(POWER(10, r.[Decimals]) AS DECIMAL(18, 6)) AS [Scale],
                        CAST(CASE WHEN r.[Mode] = N'Ratio' AND r.[IsHalfStep] = 0 THEN 1 ELSE 0 END AS BIT) AS [IsPlainRatio]) m
    CROSS APPLY (SELECT CAST(CASE WHEN m.[HasMissingLogCredit] = 1 THEN g.[CardCountIfMissingLog] ELSE k.[Working0] END AS DECIMAL(18, 6)) AS [C0],
                        CASE WHEN r.[Mode] = N'Ratio' AND m.[HasMissingLogCredit] = 0 THEN d.[ShiftCardCountShift]
                             ELSE d.[ShiftCardCountShift] - o.[Others] END AS [Cap]) c0
    CROSS APPLY (SELECT CAST(CASE r.[Formula] WHEN 0 THEN CEILING(c0.[C0] * m.[Scale]) / m.[Scale]
                                              WHEN 2 THEN FLOOR(c0.[C0] * m.[Scale]) / m.[Scale]
                                              ELSE ROUND(c0.[C0], r.[Decimals]) END AS DECIMAL(18, 6)) AS [C1]) c1
    CROSS APPLY (SELECT CAST(CASE WHEN r.[IsHalfStep] = 0 THEN c1.[C1]
                                  ELSE CASE r.[Formula] WHEN 0 THEN CEILING(c1.[C1] * 2) / 2
                                                        WHEN 2 THEN FLOOR(c1.[C1] * 2) / 2
                                                        ELSE ROUND(c1.[C1] * 2, 0) / 2 END END AS DECIMAL(18, 6)) AS [C2]) c2
    CROSS APPLY (SELECT CAST(CASE WHEN c2.[C2] > c0.[Cap] THEN CASE WHEN c0.[Cap] > 0 THEN c0.[Cap] ELSE 0 END
                                  WHEN c2.[C2] < 0 THEN 0 ELSE c2.[C2] END AS DECIMAL(6, 3)) AS [Working]) w
    WHERE d.[CanBeAbsent] = 1;

    -- Công hưởng lương của ngày = công làm + nghỉ có lương + công tác + công lễ (nghỉ không lương và BHXH không tính, D10).
    UPDATE dc
    SET [RecognizedCardCount] = dc.[WorkingCardCount] + dc.[LeavePaidCardCount] + dc.[MissionCardCount] + dc.[HolidayCardCount]
    FROM #DayCalc dc;
END;
GO

-- =========================================================================
-- 15 Rounding — giờ làm sau làm tròn (#DayCalc.NonOtMinutes, WorkingMinutes)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Rounding]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL OR OBJECT_ID(N'tempdb..#LogPair') IS NULL RETURN;

    -- Làm tròn giờ làm theo quy tắc chung của ngày: S = WorkingRoundingMinutes, F = WorkingRoundingFormula
    -- (0 = lên, 1 = gần nhất — nửa bước làm tròn lên, 2 = xuống). Không có quy tắc hoặc S = 0 → không làm tròn (A31).
    --   Giờ làm thường (NonOt) = làm tròn phút làm trên period thường tới bội của S, chặn trong [0, giờ lý thuyết của ca]
    --                            (TheoryNonOtMinutes của ca; ca không khai thì dùng phút bắt buộc của ngày).
    --   Giờ làm (Working)      = NonOt + phút làm ngoài period thường (period OT có OT được duyệt) — phần này không làm tròn ở đây.
    -- CHỈ hai cột này đổi: phút vắng, phút quy công, trễ / sớm và công đều tính trên phút CHƯA làm tròn (số lẻ của công áp sau cùng).
    -- Áp cho mọi dòng đã tính, kể cả MissingIn / MissingOut / NeedsExplanation / Exempt (A25 — TBD, đang áp mặc định);
    -- dòng InvalidPeriodBalance giữ phút thô, dòng BeforeJoinedDate / AfterStoppedDate / NoSchedule vốn không có phút nào.
    UPDATE dc
    SET [NonOtMinutes] = n.[NonOt],
        [WorkingMinutes] = n.[NonOt] + CASE WHEN dc.[WorkMinutes] > dc.[WorkNonOtMinutes] THEN dc.[WorkMinutes] - dc.[WorkNonOtMinutes] ELSE 0 END
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    LEFT JOIN [dbo].[Ta_GeneralRules] g ON g.[Id] = d.[GeneralRuleId]
    CROSS APPLY (SELECT CASE WHEN d.[ContextStatus] IS NULL AND dc.[IsInvalidBalance] = 0 THEN ISNULL(g.[WorkingRoundingMinutes], 0) ELSE 0 END AS [S],
                        ISNULL(g.[WorkingRoundingFormula], 1) AS [F],
                        CASE WHEN d.[TheoryNonOtMinutes] > 0 THEN d.[TheoryNonOtMinutes] ELSE dc.[RequiredMinutes] END AS [Theory]) p
    CROSS APPLY (SELECT CASE WHEN p.[S] <= 0 THEN dc.[WorkNonOtMinutes]
                             ELSE CASE p.[F] WHEN 0 THEN (dc.[WorkNonOtMinutes] + p.[S] - 1) / p.[S]
                                             WHEN 2 THEN dc.[WorkNonOtMinutes] / p.[S]
                                             ELSE (2 * dc.[WorkNonOtMinutes] + p.[S]) / (2 * p.[S]) END * p.[S] END AS [Rounded]) q
    CROSS APPLY (SELECT CASE WHEN p.[S] > 0 AND p.[Theory] > 0 AND q.[Rounded] > p.[Theory] THEN p.[Theory] ELSE q.[Rounded] END AS [NonOt]) n;

    -- Ngày miễn chấm công: cặp giả không phải log thật nên phút log thô của ngày là 0 (phút làm / công giữ nguyên).
    UPDATE dc
    SET [RawLogMinutes] = 0
    FROM #DayCalc dc
    JOIN #LogPair lp ON lp.[EmployeeId] = dc.[EmployeeId] AND lp.[WorkDate] = dc.[WorkDate]
    WHERE lp.[IsSynthetic] = 1;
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
    -- NeedsExplanation: ngày có log ngoài vùng (cờ HasOutOfZoneLog vẫn bật dù trạng thái khác đứng trước).
    -- Exempt (sau cùng): ngày có ca của người / ca miễn chấm công — engine không đọc log của ngày đó.
    UPDATE dc
    SET [CalculationStatus] = COALESCE(d.[ContextStatus],
            CASE WHEN dc.[IsInvalidBalance] = 1 THEN N'InvalidPeriodBalance'
                 WHEN lp.[IsSynthetic] = 0 AND lp.[PairStatus] IN (N'MissingIn', N'MissingOut') THEN lp.[PairStatus]
                 WHEN dc.[HasOutOfZoneLog] = 1 THEN N'NeedsExplanation'
                 WHEN d.[IsExempt] = 1 AND d.[HasPeriods] = 1 THEN N'Exempt' END)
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

PRINT '--- Migration 20261205_0127 completed ---';
GO
