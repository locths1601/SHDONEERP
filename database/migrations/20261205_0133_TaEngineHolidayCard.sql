-- =========================================================================
-- MIGRATION: 20261205_0133_TaEngineHolidayCard.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T15 "engine: ngày lễ và công lễ")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §9.2 (Công lễ); thiết kế engine A5, A17, A24; quyết định Q-HOL-1 / A5
--           (docs/wiki/ta-business-decisions.md)
--
-- 1. Bảng Ta_TimecardDays thêm cột lưu công lễ [HolidayCardCount] DECIMAL(6,3) NOT NULL DEFAULT 0 (thêm cột, không đổi
--    cột cũ). Dòng đã lưu trước migration giữ 0 tới lần tính lại kế tiếp.
-- 2. Phát hành lại (CREATE OR ALTER) ĐÚNG MỘT thủ tục phase: 13 HolidayCard (thân cũ ở 0108 là stub). Thủ tục điều phối
--    sp_Ta_Timecard_Calculate, các bảng tạm của 0108 và mọi phase khác giữ nguyên:
--      - result set 1 của engine đã trả cột HolidayCardCount từ 0108;
--      - CardCount (0127) đã cộng HolidayCardCount vào RecognizedCardCount (Q-HOL-3: cột riêng + tính vào công hưởng);
--      - Context (0127) đã đặt CanBeAbsent = 0 cho ngày lễ: không vắng, không công thường, không trễ / sớm
--        (cờ ApplyOnHoliday của quy tắc trễ / sớm không dùng ở v1 — A17); giờ có mặt vẫn hiện ở Working / NonOt (A24).
--
--   13 HolidayCard   công lễ = công của ca khi: ngày lễ (DayType Holiday) + đang có hợp đồng ở ngày đó (kể cả thử việc —
--                    Q-HOL-2, mặc định) + có ca + ca có định nghĩa công (> 0) hoặc giờ ca (NonOtEnd > NonOtStart).
--                    Đúng quy tắc holidayShiftCards của giao diện (frontend/src/features/ta/schedule/utils/schedule.ts).
--                    Không giảm khi đi làm ngày lễ (Q-HOL-1 / A5); OT ngày lễ chỉ qua đơn OT được duyệt (T25).
--
-- Phụ thuộc: 0098 (Ta_TimecardDays), 0108 (thủ tục điều phối + bảng tạm), 0127 (Context, CardCount).
-- Safety: Idempotent (IF NOT EXISTS cho cột; CREATE OR ALTER cho thủ tục). Thủ tục chỉ đọc: không transaction, không NOLOCK,
--         không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0133: TA engine — holiday card (công lễ) ---';
GO

-- =========================================================================
-- Cột lưu công lễ của ngày công
-- =========================================================================
IF COL_LENGTH(N'dbo.Ta_TimecardDays', N'HolidayCardCount') IS NULL
BEGIN
    ALTER TABLE [dbo].[Ta_TimecardDays]
        ADD [HolidayCardCount] DECIMAL(6,3) NOT NULL CONSTRAINT [DF_Ta_TimecardDays_HolidayCard] DEFAULT (0);
    PRINT '   + Ta_TimecardDays.HolidayCardCount';
END;
GO

-- =========================================================================
-- 13 HolidayCard — công lễ (#DayCalc.HolidayCardCount). Chạy trước CardCount vì công hưởng cộng cả công lễ.
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_HolidayCard]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#DayBound') IS NULL OR OBJECT_ID(N'tempdb..#DayCalc') IS NULL RETURN;

    -- Ngày lễ có ca: công lễ = công của ca (ShiftCardCount của ca, kể cả mẫu ngày không bắt buộc — như giao diện).
    -- Ngày lễ rơi vào ngày nghỉ (mẫu ngày không có ca) hoặc chưa gán lịch → 0. Trước ngày vào làm / sau khi nghỉ → 0.
    -- Ca không có period nào thì không có #DayBound: chỉ còn điều kiện "công > 0".
    -- T20 (Q-HOL-2, phần nghỉ — TBD, chờ chủ sản phẩm): đơn nghỉ không lương / BHXH đã duyệt phủ trọn ngày lễ thì bỏ công lễ;
    --   phát hành lại thủ tục này và thêm điều kiện loại trừ đó vào WHERE.
    UPDATE dc
    SET [HolidayCardCount] = d.[ShiftCardCountShift]
    FROM #DayCalc dc
    JOIN #Day d ON d.[EmployeeId] = dc.[EmployeeId] AND d.[WorkDate] = dc.[WorkDate]
    LEFT JOIN #DayBound b ON b.[EmployeeId] = dc.[EmployeeId] AND b.[WorkDate] = dc.[WorkDate]
    WHERE d.[IsHoliday] = 1
      AND d.[IsEmployed] = 1
      AND d.[ShiftId] IS NOT NULL
      AND (d.[ShiftCardCountShift] > 0 OR b.[NonOtEnd] > b.[NonOtStart]);
END;
GO

PRINT '--- Migration 20261205_0133 completed ---';
GO
