-- =========================================================================
-- MIGRATION: 20261205_0143_TaEngineLeavePhase.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4, ticket T20 "engine: phase nghỉ + tính lại khi đơn được quyết định")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §4.1 (P3 Leave), §2.1 (D10); thiết kế engine P3, A9, A10, A11, A23;
--           câu hỏi Q-HOL-2 (docs/wiki/ta-business-decisions.md, "Still open")
--
-- Phát hành lại (CREATE OR ALTER) ĐÚNG HAI thủ tục phase; thủ tục điều phối sp_Ta_Timecard_Calculate, các bảng tạm của 0108
-- và mọi phase khác giữ nguyên:
--   04 Leave        (thân cũ ở 0108 là stub)  khoảng nghỉ ĐÃ DUYỆT → #LeaveInt. Timeline (0108) đã phân loại đoạn Leave theo
--                   ưu tiên Có lương > BHXH > Không lương và bật cờ chồng lấn; PeriodCalc (0108) cộng phút theo loại;
--                   CardCount (0127) đã tính công nghỉ theo tỷ lệ phút và trừ chúng khỏi trần công làm.
--   13 HolidayCard  (thân cũ ở 0133)          thêm đúng MỘT điều kiện: Q-HOL-2 phần nghỉ (TBD – chờ chủ sản phẩm).
--
-- Quy tắc của phase Leave (TBD – default applied, thiết kế engine A10, A23):
--   - Chỉ đơn Status = 'Approved'. Đơn bị hủy / từ chối / đang chờ không có hiệu lực.
--   - Ngày tính lại từ ca đã resolve: Day → [đầu, cuối] các period bắt buộc không OT; HalfDay → thuật toán khối làm việc của
--     engine cũ (đúng 2 khối: AM = khối đầu, PM = khối sau; ngược lại chia đôi số phút bắt buộc); Hour → StartAt / EndAt
--     như đã lưu. (Đơn nhiều ngày lưu mỗi ngày một dòng 'Day'.)
--   - Nghỉ trên ngày lễ hoặc ngày không bắt buộc đi làm (CanBeAbsent = 0) bị bỏ qua: ghi chú LeaveIgnored_NoRequiredDay.
--     Ngày bắt buộc nhưng ca không có period bắt buộc nào: LeaveIgnored_NoRequiredPeriod.
--   - Hai loại nghỉ chồng nhau trên giờ bắt buộc: ghi chú OverlappingLeave (cờ HasOverlapConflict do Timeline bật).
--   - Nửa ngày trên ca lệch (A9): công nghỉ theo tỷ lệ phút (CardCount), có thể không đúng 0,5.
--   - Ngày lễ mà nghỉ KHÔNG LƯƠNG / BHXH đã duyệt phủ trọn giờ bắt buộc của ca: ghi chú HolidayCoveredByUnpaidLeave
--     (chỉ là thông tin). Quy tắc dùng ghi chú đó nằm DUY NHẤT ở HolidayCard bên dưới.
--
-- Phụ thuộc: 0098 (Ta_LeaveRequests, Ta_LeaveRequestIntervals, Ta_LeaveTypes), 0108 (thủ tục điều phối + bảng tạm),
--            0133 (HolidayCard, cột Ta_TimecardDays.HolidayCardCount).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Thủ tục chỉ đọc: không transaction, không NOLOCK,
--         không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0143: TA engine — leave phase ---';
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
       OR OBJECT_ID(N'tempdb..#LeaveInt') IS NULL OR OBJECT_ID(N'tempdb..#DayNote') IS NULL RETURN;

    -- 1. Dòng khoảng nghỉ của đơn ĐÃ DUYỆT trên các ngày đang tính (mọi ngày của #Day, kể cả ngày sẽ bị bỏ qua để ghi chú).
    SELECT r.[EmployeeId], i.[WorkDate], r.[Id] AS [LeaveRequestId], i.[Unit], i.[HalfDaySession], t.[PayType], i.[StartAt], i.[EndAt],
           d.[CanBeAbsent], d.[IsHoliday]
    INTO #LvSrc
    FROM #Day d
    JOIN [dbo].[Ta_LeaveRequests] r ON r.[EmployeeId] = d.[EmployeeId] AND r.[Status] = N'Approved'
                                    AND r.[FromDate] <= d.[WorkDate] AND r.[ToDate] >= d.[WorkDate]
    JOIN [dbo].[Ta_LeaveRequestIntervals] i ON i.[LeaveRequestId] = r.[Id] AND i.[WorkDate] = d.[WorkDate]
    JOIN [dbo].[Ta_LeaveTypes] t ON t.[Id] = r.[LeaveTypeId];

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
-- 13 HolidayCard — công lễ (#DayCalc.HolidayCardCount). Thân của 0133 + điều kiện Q-HOL-2 phần nghỉ.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_HolidayCard]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL
       OR OBJECT_ID(N'tempdb..#DayNote') IS NULL RETURN;

    -- Ngày lễ có ca: công lễ = công của ca (ShiftCardCount của ca, kể cả mẫu ngày không bắt buộc — như giao diện).
    -- Ngày lễ rơi vào ngày nghỉ (mẫu ngày không có ca) hoặc chưa gán lịch → 0. Trước ngày vào làm / sau khi nghỉ → 0.
    -- Ca không có period nào thì không có #DayBound: chỉ còn điều kiện "công > 0".
    UPDATE dc
    SET [HolidayCardCount] = d.[ShiftCardCountShift]
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    LEFT JOIN #DayBound b ON b.[EmployeeId] = dc.[EmployeeId] AND b.[WorkDate] = dc.[WorkDate]
    WHERE d.[IsHoliday] = 1
      AND d.[IsEmployed] = 1
      AND d.[ShiftId] IS NOT NULL
      AND (d.[ShiftCardCountShift] > 0 OR b.[NonOtEnd] > b.[NonOtStart])
      -- Q-HOL-2, phần nghỉ — TBD – owner decision pending (mặc định của notes 04): nghỉ KHÔNG LƯƠNG / BHXH đã duyệt phủ trọn
      -- ngày lễ thì KHÔNG có công lễ. Phase Leave ghi chú 'HolidayCoveredByUnpaidLeave' cho những ngày đó.
      -- Chủ sản phẩm chọn giữ công lễ (thiết kế engine A23) → xoá ĐÚNG dòng điều kiện dưới đây.
      AND NOT EXISTS (SELECT 1 FROM #DayNote n WHERE n.[EmployeeId] = dc.[EmployeeId] AND n.[WorkDate] = dc.[WorkDate] AND n.[Note] = N'HolidayCoveredByUnpaidLeave');
END;
GO

PRINT '--- Migration 20261205_0143 completed ---';
GO
