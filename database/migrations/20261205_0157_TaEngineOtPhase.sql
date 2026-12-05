-- =========================================================================
-- MIGRATION: 20261205_0157_TaEngineOtPhase.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4, ticket T25 "engine: phase OT")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §4.1 (P7), §2.1 (D5, D9); thiết kế engine P7a, P7b, A1, A4, A6, A15, A16, A24;
--           docs/hrm/ATTENDANCE_CORE_INHERITANCE_SURVEY.md §3 (dòng 1, 4); docs/wiki/ta-business-decisions.md
--           (Q-HOL-1 / A5, Q-COMP-1 / A4, Q-OT-2)
--
-- Phát hành lại (CREATE OR ALTER) ĐÚNG HAI thủ tục phase (thân cũ ở 0108 đều là stub); thủ tục điều phối
-- sp_Ta_Timecard_Calculate, các bảng tạm của 0108 và mọi phase khác giữ nguyên:
--   07 OtIntervals  khoảng OT = đăng ký (đơn ĐÃ DUYỆT hoặc period tự duyệt) ∩ cặp log hợp lệ ∩ period được OT → #OtInt,
--                   kèm mức OT (Bucket) và hệ số (RatePercent). Chạy TRƯỚC Timeline: Timeline (0108) chỉ coi đoạn trong
--                   period OT là giờ làm khi #OtInt phủ nó (A1). Cũng điền #DayBound.CenterOtStart / CenterOtEnd.
--   12 OtBuckets    làm tròn block, ngưỡng tối thiểu, cộng theo mức → #OtResult (result set 2) và các cột OT của #DayCalc.
-- Không phase nào khác phải đổi: Rounding (0127) đã cộng phút làm trong period OT có OT được duyệt vào WorkingMinutes;
-- Night (0131) đã tính phút đêm trên đoạn Working; ngày lễ giữ công lễ của HolidayCard (0143) và không có công thường.
--
-- Quy tắc của phase OT:
--   - Period được OT: period làm việc (IsWorking = 1; nghỉ giữa ca không bao giờ có OT) VÀ (period OT — OtIndex > 0 —
--     HOẶC ngày lễ HOẶC ngày không bắt buộc đi làm). Ngày lễ / ngày không bắt buộc: mọi period làm việc đều nhận OT.
--   - Đăng ký: TimeRange → [StartAt, EndAt]; ByHour → trước ca [giờ vào ca − m, giờ vào ca], giữa ca
--     [đầu period OT trong giờ ca, min(đầu + m, cuối)] (chỉ khi ca có period OT nằm trong giờ ca), sau ca
--     [giờ ra ca, giờ ra ca + m]; m = ROUND(giờ × 60).
--   - Mức OT (A6): ngày thường + period OT → OtIndex của chính period (không tách đêm); ngày lễ / ngày không bắt buộc →
--     dòng của bộ hệ số OT của ca theo (loại ngày, đêm), đêm không có dòng thì dùng dòng ngày; không có dòng nào thì
--     OtIndex của period nếu > 0, không thì không có mức ('OtScaleMissing': phút thực tế có, phút được duyệt = 0).
--   - Nghỉ bù (Q-COMP-1 / A4): phút của đơn Compensation = 'CompOff' KHÔNG vào Ot1..Ot10, chỉ vào OtCompOffMinutes; dòng
--     result set 2 vẫn mang mức (OtIndex) và hệ số (RatePercent) nó đáng ra có để T26 quy đổi (90 × 150 % = 135).
--   - Phút thực tế = làm tròn phút thô theo OtBlockMinutes / OtRoundingFormula (0 lên, 1 gần nhất, 2 xuống) của quy tắc
--     chung, theo từng (period, đơn, mức), không vượt độ dài period; phút được duyệt = 0 khi tổng phút thực tế của ngày
--     < OtMinimumMinutes. OtApprovedMinutes = Σ Ot1..Ot10 + OtCompOffMinutes.
--
-- Mặc định đang áp (TBD – default applied):
--   - A16: period AutoApproveOt = 1 không cần đơn (OT = log ∩ period, trả tiền, OtRequestId NULL).
--   - Q-OT-2: ngày không có ca → không OT, kể cả có đơn đã duyệt (ghi chú OtIgnored_NoShift); HR đổi ca theo ngày thì mới tính.
--   - A15: ngày miễn chấm công không có OT (ghi chú OtIgnored_Exempt) — cặp giả phủ giờ ca không phải giờ OT thật.
--   - Q-OT-1 / A6: phút đêm của OT ngày thường ở mức của period (notes 04 Q-OT-1 nói khác; ticket theo A6).
--   - Chồng lấn: mỗi phút OT chỉ thuộc một đăng ký — đơn tạo trước giữ phần chồng, đơn tạo sau bị cắt (legacy: giảm đơn mới
--     nhất trước); period tự duyệt có ưu tiên thấp nhất (đơn của nhân viên thắng, vd. chọn nghỉ bù).
--
-- Phụ thuộc: 0098 (Ta_OtRequests, Ta_OtScaleLines, Ta_GeneralRules, Ta_LegalEntitySettings), 0108 (thủ tục điều phối +
--            bảng tạm), 0127 (Context: #Day.IsExempt; Logs: cặp log).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Thủ tục chỉ đọc: không transaction, không NOLOCK,
--         không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0157: TA engine — OT phase ---';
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
       OR OBJECT_ID(N'tempdb..#LogPair') IS NULL OR OBJECT_ID(N'tempdb..#OtInt') IS NULL OR OBJECT_ID(N'tempdb..#DayNote') IS NULL RETURN;

    -- 1. Period OT nằm trong giờ ca (vd. OT trưa): khung của đơn "giữa ca" theo giờ.
    UPDATE b
    SET [CenterOtStart] = x.[S], [CenterOtEnd] = x.[E]
    FROM #DayBound b
    CROSS APPLY (SELECT MIN(p.[PStart]) AS [S], MAX(p.[PEnd]) AS [E]
                 FROM #Period p
                 WHERE p.[EmployeeId] = b.[EmployeeId] AND p.[WorkDate] = b.[WorkDate] AND p.[IsWorking] = 1 AND p.[OtIndex] > 0
                   AND p.[PStart] >= b.[NonOtStart] AND p.[PEnd] <= b.[NonOtEnd]) x
    WHERE x.[S] IS NOT NULL;

    -- 2. Đơn OT ĐÃ DUYỆT của các ngày đang tính. Ngày không có ca (Q-OT-2) / miễn chấm công (A15): bỏ qua, ghi chú.
    SELECT q.[Id], q.[EmployeeId], q.[WorkDate], q.[Mode], q.[StartAt], q.[EndAt], q.[BeforeNonOtHours], q.[CenterNonOtHours],
           q.[AfterNonOtHours], q.[Compensation], q.[CreatedAtUtc], d.[HasPeriods], d.[IsExempt], d.[IsEmployed]
    INTO #OtSrc
    FROM #Day d
    JOIN [dbo].[Ta_OtRequests] q ON q.[EmployeeId] = d.[EmployeeId] AND q.[WorkDate] = d.[WorkDate] AND q.[Status] = N'Approved';

    INSERT #DayNote ([EmployeeId], [WorkDate], [Note])
    SELECT DISTINCT s.[EmployeeId], s.[WorkDate], CASE WHEN s.[HasPeriods] = 0 THEN N'OtIgnored_NoShift' ELSE N'OtIgnored_Exempt' END
    FROM #OtSrc s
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
    FROM #OtSrc s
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
-- 12 OtBuckets — làm tròn block, ngưỡng tối thiểu, chia mức OT (#OtResult, #DayCalc)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_OtBuckets]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Period') IS NULL OR OBJECT_ID(N'tempdb..#OtInt') IS NULL
       OR OBJECT_ID(N'tempdb..#OtResult') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL RETURN;
    IF NOT EXISTS (SELECT 1 FROM #OtInt) RETURN;

    -- 1. Một nhóm cho mỗi (period, đơn, mức): phút thô = Σ mảnh; phút thực tế = làm tròn block của quy tắc chung
    --    (B = OtBlockMinutes, F = OtRoundingFormula: 0 lên, 1 gần nhất — nửa block làm tròn lên, 2 xuống), không vượt period.
    INSERT #OtResult ([EmployeeId], [WorkDate], [OtRequestId], [Compensation], [PeriodSeq], [OtIndex], [RatePercent],
                      [RawMinutes], [RealMinutes], [ApprovedMinutes])
    SELECT x.[EmployeeId], x.[WorkDate], x.[OtRequestId], x.[Compensation], x.[PeriodSeq], x.[Bucket], x.[RatePercent], x.[Raw],
           CASE WHEN r.[Rounded] > p.[PeriodMinutes] THEN p.[PeriodMinutes] ELSE r.[Rounded] END, 0
    FROM (SELECT i.[EmployeeId], i.[WorkDate], i.[OtRequestId], i.[Compensation], i.[PeriodSeq], i.[Bucket], i.[RatePercent],
                 SUM(i.[RawMinutes]) AS [Raw]
          FROM #OtInt i
          GROUP BY i.[EmployeeId], i.[WorkDate], i.[OtRequestId], i.[Compensation], i.[PeriodSeq], i.[Bucket], i.[RatePercent]) x
    JOIN #Period p ON p.[EmployeeId] = x.[EmployeeId] AND p.[WorkDate] = x.[WorkDate] AND p.[PeriodSeq] = x.[PeriodSeq]
    JOIN #Day d ON d.[EmployeeId] = x.[EmployeeId] AND d.[WorkDate] = x.[WorkDate]
    LEFT JOIN [dbo].[Ta_GeneralRules] g ON g.[Id] = d.[GeneralRuleId]
    CROSS APPLY (SELECT ISNULL(g.[OtBlockMinutes], 0) AS [B], ISNULL(g.[OtRoundingFormula], 2) AS [F]) k
    CROSS APPLY (SELECT CASE WHEN k.[B] <= 0 THEN x.[Raw]
                             ELSE CASE k.[F] WHEN 0 THEN (x.[Raw] + k.[B] - 1) / k.[B]
                                             WHEN 1 THEN (2 * x.[Raw] + k.[B]) / (2 * k.[B])
                                             ELSE x.[Raw] / k.[B] END * k.[B] END AS [Rounded]) r;

    -- 2. Ngưỡng tối thiểu theo NGÀY (F13): tổng phút thực tế < OtMinimumMinutes → không phút nào được duyệt.
    --    Nhóm không có mức OT (OtScaleMissing) không được duyệt.
    UPDATE o
    SET [ApprovedMinutes] = CASE WHEN o.[OtIndex] IS NULL THEN 0
                                 WHEN ISNULL(g.[OtMinimumMinutes], 0) > 0 AND t.[OtReal] < g.[OtMinimumMinutes] THEN 0
                                 ELSE o.[RealMinutes] END
    FROM #OtResult o
    JOIN #Day d ON d.[EmployeeId] = o.[EmployeeId] AND d.[WorkDate] = o.[WorkDate]
    LEFT JOIN [dbo].[Ta_GeneralRules] g ON g.[Id] = d.[GeneralRuleId]
    JOIN (SELECT [EmployeeId], [WorkDate], SUM([RealMinutes]) AS [OtReal] FROM #OtResult GROUP BY [EmployeeId], [WorkDate]) t
      ON t.[EmployeeId] = o.[EmployeeId] AND t.[WorkDate] = o.[WorkDate];

    -- 3. Cột OT của ngày: mức trả tiền chỉ gồm đơn Pay (D5); nghỉ bù riêng (D9, Q-COMP-1 / A4).
    UPDATE dc
    SET [OtRealMinutes] = a.[Real], [OtApprovedMinutes] = a.[Approved],
        [Ot1Minutes] = a.[L1], [Ot2Minutes] = a.[L2], [Ot3Minutes] = a.[L3], [Ot4Minutes] = a.[L4], [Ot5Minutes] = a.[L5],
        [Ot6Minutes] = a.[L6], [Ot7Minutes] = a.[L7], [Ot8Minutes] = a.[L8], [Ot9Minutes] = a.[L9], [Ot10Minutes] = a.[L10],
        [OtCompOffMinutes] = a.[CompOff]
    FROM #DayCalc dc
    JOIN (SELECT o.[EmployeeId], o.[WorkDate], SUM(o.[RealMinutes]) AS [Real], SUM(o.[ApprovedMinutes]) AS [Approved],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 1 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L1],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 2 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L2],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 3 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L3],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 4 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L4],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 5 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L5],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 6 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L6],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 7 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L7],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 8 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L8],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 9 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L9],
                 SUM(CASE WHEN o.[Compensation] = N'Pay' AND o.[OtIndex] = 10 THEN o.[ApprovedMinutes] ELSE 0 END) AS [L10],
                 SUM(CASE WHEN o.[Compensation] = N'CompOff' THEN o.[ApprovedMinutes] ELSE 0 END) AS [CompOff]
          FROM #OtResult o
          GROUP BY o.[EmployeeId], o.[WorkDate]) a
      ON a.[EmployeeId] = dc.[EmployeeId] AND a.[WorkDate] = dc.[WorkDate];
END;
GO

PRINT '--- Migration 20261205_0157 completed ---';
GO
