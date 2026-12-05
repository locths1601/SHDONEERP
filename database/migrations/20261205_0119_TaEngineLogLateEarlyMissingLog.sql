-- =========================================================================
-- MIGRATION: 20261205_0119_TaEngineLogLateEarlyMissingLog.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T12 "engine: cửa sổ log, trễ / sớm, thiếu log")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §4.1 (P4, ShiftAllowTimeRule, Late/Early); docs/wiki/ta-business-decisions.md (A7)
--
-- Phát hành lại (CREATE OR ALTER) ĐÚNG các thủ tục phase của ticket này; thủ tục điều phối sp_Ta_Timecard_Calculate và
-- các bảng tạm của migration 0108 giữ nguyên.
--
--   03 Allowance   #Allow = ngưỡng miễn trễ / sớm của quy tắc trễ-sớm của ngày (ca, hoặc đổi ca theo ngày).
--                  T27 phát hành lại để cộng thêm đơn vào trễ / ra sớm đã duyệt.
--   06 Logs        thêm: khoảng chống trùng của quy tắc log (log nằm trong khoảng này tính từ giờ vào là cùng một lần bấm,
--                  không phải giờ ra); cờ có log ngoài vùng của ngày.
--   11 LateEarly   trễ / sớm thực tế theo period, trễ / sớm sau miễn trừ và phút được châm chước theo ngày.
--   14 CardCount   thêm: công khi thiếu MỘT phía log (CardCountIfMissingLog — quyết định A7); số lẻ và công thức làm tròn
--                  công làm của quy tắc chung (golden O2 cần 2 số lẻ). Chế độ HalfStep / Threshold / PresenceFixed vẫn là T13.
--   16 Finalize    thêm trạng thái NeedsExplanation (có log ngoài vùng), đứng sau MissingIn / MissingOut.
--
-- Phụ thuộc: 0098 (schema Ta_*), 0108 (thủ tục điều phối + bảng tạm).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Chỉ đọc: không transaction, không NOLOCK, không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0119: TA engine — log windows, late/early, missing log ---';
GO

-- =========================================================================
-- 03 Allowance — ngưỡng miễn trễ / sớm của ngày (#Allow)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Allowance]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Allow') IS NULL RETURN;

    -- Quy tắc trễ-sớm của ngày = của đổi ca theo ngày nếu có, không thì của ca (#Day.LateEarlyRuleId).
    -- Ngày không có quy tắc → không có dòng #Allow = không miễn phút nào, trừ một lần theo ngày (A31).
    -- T27: cộng LateInMinutes / EarlyOutMinutes của Ta_LateEarlyRequests đã duyệt phủ ngày đó (D4).
    INSERT #Allow ([EmployeeId], [WorkDate], [AllowLate], [AllowEarly], [BasedOnShiftEndPoints], [ApplyOnHoliday])
    SELECT d.[EmployeeId], d.[WorkDate], r.[AllowLateInMinutes], r.[AllowEarlyOutMinutes], r.[BasedOnShiftEndPoints], r.[ApplyOnHoliday]
    FROM #Day d
    JOIN [dbo].[Ta_LateEarlyRules] r ON r.[Id] = d.[LateEarlyRuleId]
    WHERE d.[HasPeriods] = 1;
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
    -- T13: ngày miễn chấm công (#Day.IsExempt = 1) cần một cặp giả [NonOtStart, NonOtEnd] với IsSynthetic = 1.
END;
GO

-- =========================================================================
-- 11 LateEarly — trễ / sớm thực tế và sau miễn trừ, phút được châm chước (#PeriodCalc, #DayCalc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_LateEarly]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Period') IS NULL OR OBJECT_ID(N'tempdb..#Seg') IS NULL OR OBJECT_ID(N'tempdb..#LogPair') IS NULL
       OR OBJECT_ID(N'tempdb..#Allow') IS NULL OR OBJECT_ID(N'tempdb..#PeriodCalc') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL RETURN;

    -- Trễ của period = phút VẮNG kết thúc trước (hoặc đúng) giờ vào; sớm = phút vắng bắt đầu sau (hoặc đúng) giờ ra.
    -- Chỉ period bắt buộc không phải OT và chỉ khi có cặp log hợp lệ: nghỉ giữa ca, nghỉ phép, công tác không bao giờ là
    -- trễ / sớm; không có cặp hợp lệ thì ngày chỉ là vắng. Ngày lễ không có đoạn vắng nên không có trễ / sớm (A17).
    UPDATE c
    SET [LateMinutes] = a.[Late], [EarlyMinutes] = a.[Early]
    FROM #PeriodCalc c
    JOIN (SELECT s.[EmployeeId], s.[WorkDate], s.[PeriodSeq],
                 SUM(CASE WHEN s.[SegEnd] <= lp.[ActualIn] THEN s.[SegMinutes] ELSE 0 END) AS [Late],
                 SUM(CASE WHEN s.[SegStart] >= lp.[ActualOut] THEN s.[SegMinutes] ELSE 0 END) AS [Early]
          FROM #Seg s
          JOIN #Period p ON p.[EmployeeId] = s.[EmployeeId] AND p.[WorkDate] = s.[WorkDate] AND p.[PeriodSeq] = s.[PeriodSeq]
          JOIN #LogPair lp ON lp.[EmployeeId] = s.[EmployeeId] AND lp.[WorkDate] = s.[WorkDate]
          WHERE s.[SegType] = N'Absent' AND p.[IsReqNonOt] = 1 AND lp.[IsValid] = 1
          GROUP BY s.[EmployeeId], s.[WorkDate], s.[PeriodSeq]) a
      ON a.[EmployeeId] = c.[EmployeeId] AND a.[WorkDate] = c.[WorkDate] AND a.[PeriodSeq] = c.[PeriodSeq];

    -- Theo ngày (thiết kế engine A3 — TBD, đang áp mặc định):
    --   BasedOnShiftEndPoints = 1: ngưỡng miễn trừ MỘT lần cho cả ngày;
    --   BasedOnShiftEndPoints = 0: trừ theo TỪNG period (công thức của engine cũ).
    -- Phút được châm chước = phần trễ / sớm được miễn, không vượt phút vắng trên các period quy công; phút này được
    -- cộng lại vào tử số công làm, KHÔNG làm giảm phút vắng.
    UPDATE dc
    SET [RealLateMinutes] = a.[RealLate], [CalculatedLateMinutes] = k.[CalcLate],
        [RealEarlyMinutes] = a.[RealEarly], [CalculatedEarlyMinutes] = k.[CalcEarly],
        [GraceMinutes] = CASE WHEN dc.[AbsentCardMinutes] < (a.[RealLate] - k.[CalcLate]) + (a.[RealEarly] - k.[CalcEarly])
                              THEN dc.[AbsentCardMinutes] ELSE (a.[RealLate] - k.[CalcLate]) + (a.[RealEarly] - k.[CalcEarly]) END
    FROM #DayCalc dc
    JOIN (SELECT c.[EmployeeId], c.[WorkDate],
                 ISNULL(MAX(CAST(al.[BasedOnShiftEndPoints] AS INT)), 1) AS [EndPoints],
                 ISNULL(MAX(al.[AllowLate]), 0) AS [AllowLate], ISNULL(MAX(al.[AllowEarly]), 0) AS [AllowEarly],
                 SUM(c.[LateMinutes]) AS [RealLate], SUM(c.[EarlyMinutes]) AS [RealEarly],
                 SUM(CASE WHEN c.[LateMinutes] > ISNULL(al.[AllowLate], 0) THEN c.[LateMinutes] - ISNULL(al.[AllowLate], 0) ELSE 0 END) AS [LateByPeriod],
                 SUM(CASE WHEN c.[EarlyMinutes] > ISNULL(al.[AllowEarly], 0) THEN c.[EarlyMinutes] - ISNULL(al.[AllowEarly], 0) ELSE 0 END) AS [EarlyByPeriod]
          FROM #PeriodCalc c
          LEFT JOIN #Allow al ON al.[EmployeeId] = c.[EmployeeId] AND al.[WorkDate] = c.[WorkDate]
          GROUP BY c.[EmployeeId], c.[WorkDate]) a
      ON a.[EmployeeId] = dc.[EmployeeId] AND a.[WorkDate] = dc.[WorkDate]
    CROSS APPLY (SELECT
            CASE WHEN a.[EndPoints] = 0 THEN a.[LateByPeriod]
                 WHEN a.[RealLate] > a.[AllowLate] THEN a.[RealLate] - a.[AllowLate] ELSE 0 END AS [CalcLate],
            CASE WHEN a.[EndPoints] = 0 THEN a.[EarlyByPeriod]
                 WHEN a.[RealEarly] > a.[AllowEarly] THEN a.[RealEarly] - a.[AllowEarly] ELSE 0 END AS [CalcEarly]) k;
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
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL
       OR OBJECT_ID(N'tempdb..#LogPair') IS NULL RETURN;

    -- Công của ca: chỉ ngày bắt buộc đi làm của người đang có hợp đồng (kể cả ngày lễ) (A13).
    UPDATE dc
    SET [ShiftCardCount] = d.[ShiftCardCountShift]
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    WHERE d.[IsRequiredDay] = 1 AND d.[IsEmployed] = 1;

    -- Công thường chỉ có trên ngày có thể vắng (bắt buộc đi làm, không phải lễ, đang có hợp đồng).
    -- Mẫu số = phút của các period dùng để quy công; tử số công làm = phút làm trên các period đó + phút được châm chước.
    -- Công làm: chế độ TỶ LỆ, làm tròn theo số lẻ + công thức của quy tắc chung (0 = lên, 1 = gần nhất, 2 = xuống;
    --   không có quy tắc → 3 số lẻ, gần nhất — A31), chặn trong [0, công của ca].
    -- Thiếu MỘT phía log (quyết định A7): quy tắc chung có CardCountIfMissingLog > 0 và ngày chỉ có vào HOẶC chỉ có ra
    --   → công làm = giá trị đó, không vượt (công của ca − công nghỉ / công tác); phút vẫn là phút vắng. Khi đó công vắng
    --   = phần còn lại của công ca. Không có log nào thì KHÔNG áp dụng; NULL và 0 = không cho công.
    -- T13: chế độ HalfStep / Threshold / PresenceFixed và làm tròn nửa công.
    UPDATE dc
    SET [TotalMinutesForCardCount] = dc.[WorkCardMinutes] + dc.[GraceMinutes],
        [WorkingCardCountRaw] = k.[Working0],
        [WorkingCardCount] = w.[Working],
        [LeavePaidCardCount] = o.[LeavePaid],
        [LeaveSocialInsuranceCardCount] = o.[LeaveSi],
        [LeaveUnpaidCardCount] = o.[LeaveUnpaid],
        [MissionCardCount] = o.[Mission],
        [AbsentCardCount] = CASE WHEN m.[HasMissingLogCredit] = 1
                                 THEN CASE WHEN d.[ShiftCardCountShift] - w.[Working] - o.[Others] > 0
                                           THEN d.[ShiftCardCountShift] - w.[Working] - o.[Others] ELSE 0 END
                                 WHEN b.[CardDenMinutes] > 0 AND dc.[AbsentMinutes] > dc.[GraceMinutes]
                                 THEN ROUND((dc.[AbsentMinutes] - dc.[GraceMinutes]) * d.[ShiftCardCountShift] / b.[CardDenMinutes], 3) ELSE 0 END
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
    CROSS APPLY (SELECT CAST(CASE WHEN b.[CardDenMinutes] > 0
                                  THEN CAST(dc.[WorkCardMinutes] + dc.[GraceMinutes] AS DECIMAL(18, 6)) * d.[ShiftCardCountShift] / b.[CardDenMinutes]
                                  ELSE 0 END AS DECIMAL(18, 6)) AS [Working0]) k
    CROSS APPLY (SELECT CAST(CASE WHEN g.[CardCountIfMissingLog] > 0 AND k.[Working0] = 0
                                       AND lp.[IsSynthetic] = 0 AND lp.[PairStatus] IN (N'MissingIn', N'MissingOut') THEN 1 ELSE 0 END AS BIT) AS [HasMissingLogCredit],
                        CAST(POWER(10, ISNULL(g.[CardCountDecimals], 3)) AS DECIMAL(18, 6)) AS [Scale],
                        ISNULL(g.[CardCountRoundingFormula], 1) AS [Formula]) m
    CROSS APPLY (SELECT CAST(CASE WHEN m.[HasMissingLogCredit] = 1 THEN g.[CardCountIfMissingLog] ELSE k.[Working0] END AS DECIMAL(18, 6)) AS [C0],
                        CASE WHEN m.[HasMissingLogCredit] = 1 THEN d.[ShiftCardCountShift] - o.[Others] ELSE d.[ShiftCardCountShift] END AS [Cap]) c0
    CROSS APPLY (SELECT CAST(CASE m.[Formula] WHEN 0 THEN CEILING(c0.[C0] * m.[Scale]) / m.[Scale]
                                              WHEN 2 THEN FLOOR(c0.[C0] * m.[Scale]) / m.[Scale]
                                              ELSE ROUND(c0.[C0], ISNULL(g.[CardCountDecimals], 3)) END AS DECIMAL(18, 6)) AS [C1]) c1
    CROSS APPLY (SELECT CAST(CASE WHEN c1.[C1] > c0.[Cap] THEN CASE WHEN c0.[Cap] > 0 THEN c0.[Cap] ELSE 0 END
                                  WHEN c1.[C1] < 0 THEN 0 ELSE c1.[C1] END AS DECIMAL(6, 3)) AS [Working]) w
    WHERE d.[CanBeAbsent] = 1;

    -- Công hưởng lương của ngày = công làm + nghỉ có lương + công tác + công lễ (nghỉ không lương và BHXH không tính, D10).
    UPDATE dc
    SET [RecognizedCardCount] = dc.[WorkingCardCount] + dc.[LeavePaidCardCount] + dc.[MissionCardCount] + dc.[HolidayCardCount]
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
    -- NeedsExplanation: ngày có log ngoài vùng (cờ HasOutOfZoneLog vẫn bật dù trạng thái khác đứng trước).
    -- T13 thêm Exempt sau cùng.
    UPDATE dc
    SET [CalculationStatus] = COALESCE(d.[ContextStatus],
            CASE WHEN dc.[IsInvalidBalance] = 1 THEN N'InvalidPeriodBalance'
                 WHEN lp.[IsSynthetic] = 0 AND lp.[PairStatus] IN (N'MissingIn', N'MissingOut') THEN lp.[PairStatus]
                 WHEN dc.[HasOutOfZoneLog] = 1 THEN N'NeedsExplanation' END)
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

PRINT '--- Migration 20261205_0119 completed ---';
GO
