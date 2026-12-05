-- =========================================================================
-- MIGRATION: 20261205_0131_TaEngineNightMinutes.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T14 "engine: ca qua đêm và phút đêm")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §4.1 (Night, D7); thiết kế engine P5b (F16), A26
--
-- Phát hành lại (CREATE OR ALTER) ĐÚNG MỘT thủ tục phase: 09 Night (thân cũ ở 0108 là stub). Thủ tục điều phối
-- sp_Ta_Timecard_Calculate, các bảng tạm của 0108 và mọi phase khác giữ nguyên.
--
--   09 Night       khung giờ đêm của pháp nhân (Ta_LegalEntitySettings, không có dòng → 22:00–06:00) ghi vào
--                  #Day.NightStartMin / NightEndMin; phút đêm của từng đoạn Working ghi vào #Seg.NightMinutes.
--                  PeriodCalc (0108) đã cộng NightMinutes (mọi period) và NightNonOtMinutes (period OtIndex = 0).
--
-- Ca qua đêm không cần phase nào khác: offset period tính từ 00:00 của ngày công (tới 2880), nên dòng kết quả nằm ở ngày
-- bắt đầu ca và cửa sổ log neo vào giờ vào / ra thật của ca; log sau nửa đêm rơi vào cửa sổ ra của ca hôm trước.
-- Một log vẫn có thể thuộc hai ngày công khi cửa sổ hai ngày chồng nhau (A26, giữ như legacy).
--
-- Phụ thuộc: 0098 (Ta_LegalEntitySettings), 0108 (thủ tục điều phối + bảng tạm).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Chỉ đọc: không transaction, không NOLOCK, không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0131: TA engine — night minutes ---';
GO

-- =========================================================================
-- 09 Night — khung giờ đêm theo pháp nhân, phút đêm của từng đoạn làm việc (#Day.NightStartMin/NightEndMin, #Seg.NightMinutes)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Night]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Seg') IS NULL RETURN;

    -- Khung giờ đêm theo pháp nhân của ngày (D7): phút tính từ 00:00; không có thiết lập → 22:00–06:00.
    -- Ràng buộc bảng: 0..1439 và Start <> End. Start > End = khung qua nửa đêm (kết thúc ở ngày hôm sau).
    UPDATE d
    SET [NightStartMin] = ISNULL(st.[NightStartMinutes], 1320),
        [NightEndMin] = ISNULL(st.[NightEndMinutes], 360)
    FROM #Day d
    LEFT JOIN [dbo].[Ta_LegalEntitySettings] st ON st.[LegalEntityId] = d.[LegalEntityId];

    -- Phút đêm của một đoạn Working = tổng phần giao với ba khung đêm neo ở ngày công − 1, ngày công, ngày công + 1
    -- (legacy F16). Mỗi khung dài < 24 giờ nên ba khung không chồng nhau; đoạn của ca nằm trong [ngày công, ngày công + 2]
    -- (offset period tối đa 2880) nên ba mốc là đủ. Đoạn nghỉ phép / công tác / vắng / ngoài giờ không có phút đêm.
    UPDATE s
    SET [NightMinutes] = n.[Night]
    FROM #Seg s
    JOIN #Day d ON d.[EmployeeId] = s.[EmployeeId] AND d.[WorkDate] = s.[WorkDate]
    CROSS APPLY (
        SELECT SUM(CASE WHEN x.[OEnd] > x.[OStart] THEN DATEDIFF(MINUTE, x.[OStart], x.[OEnd]) ELSE 0 END) AS [Night]
        FROM (VALUES (-1), (0), (1)) a([DayShift])
        CROSS APPLY (SELECT DATEADD(DAY, a.[DayShift], CAST(d.[WorkDate] AS DATETIME2(0))) AS [Anchor]) b
        CROSS APPLY (SELECT DATEADD(MINUTE, d.[NightStartMin], b.[Anchor]) AS [NS],
                            DATEADD(MINUTE, d.[NightEndMin] + CASE WHEN d.[NightStartMin] > d.[NightEndMin] THEN 1440 ELSE 0 END, b.[Anchor]) AS [NE]) w
        CROSS APPLY (SELECT CASE WHEN s.[SegStart] > w.[NS] THEN s.[SegStart] ELSE w.[NS] END AS [OStart],
                            CASE WHEN s.[SegEnd] < w.[NE] THEN s.[SegEnd] ELSE w.[NE] END AS [OEnd]) x
    ) n
    WHERE s.[SegType] = N'Working';
END;
GO

PRINT '--- Migration 20261205_0131 completed ---';
GO
