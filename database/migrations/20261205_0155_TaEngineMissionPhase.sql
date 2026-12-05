-- =========================================================================
-- MIGRATION: 20261205_0155_TaEngineMissionPhase.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4, ticket T23 "engine: phủ công tác")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §4.1 (P3 Mission), §2.1 (D12), §10 (G7); thiết kế engine P3, P5, A2, A10;
--           docs/hrm/ATTENDANCE_CORE_INHERITANCE_SURVEY.md §3 ("Phát hiện thêm"); docs/wiki/ta-business-decisions.md (A2 / G7)
--
-- Phát hành lại (CREATE OR ALTER) ĐÚNG MỘT thủ tục phase; thủ tục điều phối sp_Ta_Timecard_Calculate, các bảng tạm của 0108
-- và mọi phase khác giữ nguyên:
--   05 Mission  (thân cũ ở 0108 là stub)  khoảng công tác ĐÃ DUYỆT → #MissionInt. Timeline (0108) đã chỉ bật cờ công tác trên
--               period bắt buộc không OT và phân loại Nghỉ phép > Công tác > Làm việc (công tác thắng log trên cùng đoạn);
--               PeriodCalc (0108) cộng phút công tác; CardCount (0127) tính công tác theo tỷ lệ phút và trừ khỏi trần công làm;
--               LateEarly (0119) chỉ đếm trễ / sớm trên đoạn Vắng nên giờ công tác không bao giờ là trễ / sớm.
--
-- Quy tắc của phase Mission (TBD – default applied):
--   - Chỉ đơn Status = 'Approved'. Đơn nháp / đang chờ / từ chối / hủy không có hiệu lực.
--   - Day / MultiDay → [đầu, cuối] các period bắt buộc không OT của ca đã resolve hôm đó (A10: đổi ca sau khi lập đơn thì
--     theo ca mới). HalfDay / Hour → StartAt / EndAt như đã lưu (bảng khoảng công tác không lưu buổi sáng / chiều).
--   - Công tác chỉ phủ period bắt buộc không OT (D12): ngày không có ca (vd. thứ Bảy "Ca off") hoặc ca không có period bắt
--     buộc nào → 0 phút, ghi chú MissionIgnored_NoRequiredPeriod; HR muốn tính công thì đổi ca theo ngày sang ca
--     "công tác cuối tuần" (Source 'MissionWeekend'). Khoảng theo giờ không giao period bắt buộc nào: cùng ghi chú.
--   - Ngày lễ hoặc ngày không bắt buộc đi làm (CanBeAbsent = 0) mà có ca: công tác bị bỏ qua, ghi chú
--     MissionIgnored_NoRequiredDay (như nghỉ phép, A23) — ngày lễ đã có công lễ, ngày không bắt buộc chờ HR đổi ca.
--   - Khoảng hở giữa log ra cuối và đầu công tác (hoặc giữa cuối công tác và log vào đầu) là VẮNG và tính trễ / sớm theo
--     thuật toán (A2, golden G7); không cần mã ở đây.
--   - Công tác trùng nghỉ phép đã duyệt trên giờ bắt buộc: nghỉ thắng (Timeline), ở đây chỉ ghi chú MissionUnderLeave.
--
-- Phụ thuộc: 0098 (Ta_MissionRequests, Ta_MissionRequestIntervals), 0108 (thủ tục điều phối + bảng tạm),
--            0143 (Leave đã điền #LeaveInt trước phase này).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Thủ tục chỉ đọc: không transaction, không NOLOCK,
--         không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0155: TA engine — mission phase ---';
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
       OR OBJECT_ID(N'tempdb..#MissionInt') IS NULL OR OBJECT_ID(N'tempdb..#LeaveInt') IS NULL OR OBJECT_ID(N'tempdb..#DayNote') IS NULL RETURN;

    -- 1. Dòng khoảng công tác của đơn ĐÃ DUYỆT trên các ngày đang tính (mọi ngày của #Day, kể cả ngày sẽ bị bỏ qua để ghi chú).
    SELECT r.[EmployeeId], i.[WorkDate], r.[Id] AS [MissionRequestId], r.[Unit], i.[StartAt], i.[EndAt], d.[CanBeAbsent]
    INTO #MsSrc
    FROM #Day d
    JOIN [dbo].[Ta_MissionRequests] r ON r.[EmployeeId] = d.[EmployeeId] AND r.[Status] = N'Approved'
                                      AND r.[FromDate] <= d.[WorkDate] AND r.[ToDate] >= d.[WorkDate]
    JOIN [dbo].[Ta_MissionRequestIntervals] i ON i.[MissionRequestId] = r.[Id] AND i.[WorkDate] = d.[WorkDate];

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

PRINT '--- Migration 20261205_0155 completed ---';
GO
