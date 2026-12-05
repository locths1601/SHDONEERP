-- =========================================================================
-- MIGRATION: 20261205_0151_TaTimecardOverrideEffective.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-5, ticket T32 — sửa tay bảng công)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §2.1 (D11), §3.5 (Ta_TimecardDayOverrides: giá trị hiệu lực = sửa tay ?? engine)
-- Mô tả: phát hành lại fn_Ta_Timecard_DayEffective — NƠI DUY NHẤT áp "sửa tay đang hiệu lực ?? giá trị engine". Thân giống hệt
--        bản 0134 (giữ HolidayCardCount), chỉ đổi đúng một cột:
--   RecognizedCardCount (công được hưởng) là TỔNG Working + LeavePaid + Mission + Holiday. Trước đây sửa tay một thành phần không
--   làm đổi tổng (sửa "Công làm việc" 0,99 → 1 mà công hưởng vẫn 0,99). Nay: sửa tay trực tiếp công hưởng thì thắng; không thì
--   = giá trị engine + phần chênh (sửa tay − engine) của các thành phần đang sửa tay. Cùng cách LeaveMinutes / TotalOtMinutes
--   vốn đã cộng từ các giá trị hiệu lực. (TBD – default applied, T32.)
--   sp_Ta_Timecard_Grid_GetPaged, sp_Ta_Timecard_Day_GetDetail và thủ tục "Công của tôi" đọc qua hàm này nên không phải đổi.
-- Phụ thuộc: 0098 (Ta_TimecardDayOverrides), 0121, 0133, 0134.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL. Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0151: TA timecard — effective value with manual overrides ---';
GO

-- =========================================================================
-- Giá trị hiệu lực của một ngày công (1 dòng; không có dòng khi @TimecardDayId không tồn tại)
-- =========================================================================
CREATE OR ALTER FUNCTION [dbo].[fn_Ta_Timecard_DayEffective] (@TimecardDayId UNIQUEIDENTIFIER)
RETURNS TABLE
AS
RETURN
    SELECT e.[WorkingMinutes], e.[NonOtMinutes],
           e.[PaidLeaveMinutes] + e.[UnpaidLeaveMinutes] + e.[SocialInsuranceLeaveMinutes] AS [LeaveMinutes],
           e.[PaidLeaveMinutes], e.[UnpaidLeaveMinutes], e.[SocialInsuranceLeaveMinutes],
           e.[MissionMinutes], e.[AbsentMinutes], e.[NightMinutes], e.[NightNonOtMinutes],
           e.[CalculatedLateMinutes], e.[CalculatedEarlyMinutes],
           e.[Ot1Minutes], e.[Ot2Minutes], e.[Ot3Minutes], e.[Ot4Minutes], e.[Ot5Minutes],
           e.[Ot6Minutes], e.[Ot7Minutes], e.[Ot8Minutes], e.[Ot9Minutes], e.[Ot10Minutes],
           e.[Ot1Minutes] + e.[Ot2Minutes] + e.[Ot3Minutes] + e.[Ot4Minutes] + e.[Ot5Minutes]
             + e.[Ot6Minutes] + e.[Ot7Minutes] + e.[Ot8Minutes] + e.[Ot9Minutes] + e.[Ot10Minutes] AS [TotalOtMinutes],
           e.[OtCompOffMinutes],
           e.[WorkingCardCount], e.[LeavePaidCardCount], e.[LeaveUnpaidCardCount], e.[LeaveSocialInsuranceCardCount],
           e.[MissionCardCount], e.[AbsentCardCount], e.[HolidayCardCount], e.[RecognizedCardCount],
           e.[OverrideCount]
    FROM [dbo].[Ta_TimecardDays] d
    -- Mỗi trường tối đa một sửa tay đang hiệu lực (UX_Ta_TimecardDayOverrides_Active) → MAX chỉ để xoay dòng thành cột.
    OUTER APPLY (
        SELECT COUNT(1) AS [OverrideCount],
               MAX(CASE WHEN x.[FieldName] = N'WorkingMinutes' THEN x.[OverrideValue] END) AS [WorkingMinutes],
               MAX(CASE WHEN x.[FieldName] = N'NonOtMinutes' THEN x.[OverrideValue] END) AS [NonOtMinutes],
               MAX(CASE WHEN x.[FieldName] = N'PaidLeaveMinutes' THEN x.[OverrideValue] END) AS [PaidLeaveMinutes],
               MAX(CASE WHEN x.[FieldName] = N'UnpaidLeaveMinutes' THEN x.[OverrideValue] END) AS [UnpaidLeaveMinutes],
               MAX(CASE WHEN x.[FieldName] = N'SocialInsuranceLeaveMinutes' THEN x.[OverrideValue] END) AS [SocialInsuranceLeaveMinutes],
               MAX(CASE WHEN x.[FieldName] = N'MissionMinutes' THEN x.[OverrideValue] END) AS [MissionMinutes],
               MAX(CASE WHEN x.[FieldName] = N'AbsentMinutes' THEN x.[OverrideValue] END) AS [AbsentMinutes],
               MAX(CASE WHEN x.[FieldName] = N'NightMinutes' THEN x.[OverrideValue] END) AS [NightMinutes],
               MAX(CASE WHEN x.[FieldName] = N'NightNonOtMinutes' THEN x.[OverrideValue] END) AS [NightNonOtMinutes],
               MAX(CASE WHEN x.[FieldName] = N'CalculatedLateMinutes' THEN x.[OverrideValue] END) AS [CalculatedLateMinutes],
               MAX(CASE WHEN x.[FieldName] = N'CalculatedEarlyMinutes' THEN x.[OverrideValue] END) AS [CalculatedEarlyMinutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot1Minutes' THEN x.[OverrideValue] END) AS [Ot1Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot2Minutes' THEN x.[OverrideValue] END) AS [Ot2Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot3Minutes' THEN x.[OverrideValue] END) AS [Ot3Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot4Minutes' THEN x.[OverrideValue] END) AS [Ot4Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot5Minutes' THEN x.[OverrideValue] END) AS [Ot5Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot6Minutes' THEN x.[OverrideValue] END) AS [Ot6Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot7Minutes' THEN x.[OverrideValue] END) AS [Ot7Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot8Minutes' THEN x.[OverrideValue] END) AS [Ot8Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot9Minutes' THEN x.[OverrideValue] END) AS [Ot9Minutes],
               MAX(CASE WHEN x.[FieldName] = N'Ot10Minutes' THEN x.[OverrideValue] END) AS [Ot10Minutes],
               MAX(CASE WHEN x.[FieldName] = N'OtCompOffMinutes' THEN x.[OverrideValue] END) AS [OtCompOffMinutes],
               MAX(CASE WHEN x.[FieldName] = N'WorkingCardCount' THEN x.[OverrideValue] END) AS [WorkingCardCount],
               MAX(CASE WHEN x.[FieldName] = N'LeavePaidCardCount' THEN x.[OverrideValue] END) AS [LeavePaidCardCount],
               MAX(CASE WHEN x.[FieldName] = N'LeaveUnpaidCardCount' THEN x.[OverrideValue] END) AS [LeaveUnpaidCardCount],
               MAX(CASE WHEN x.[FieldName] = N'LeaveSocialInsuranceCardCount' THEN x.[OverrideValue] END) AS [LeaveSocialInsuranceCardCount],
               MAX(CASE WHEN x.[FieldName] = N'MissionCardCount' THEN x.[OverrideValue] END) AS [MissionCardCount],
               MAX(CASE WHEN x.[FieldName] = N'AbsentCardCount' THEN x.[OverrideValue] END) AS [AbsentCardCount],
               MAX(CASE WHEN x.[FieldName] = N'HolidayCardCount' THEN x.[OverrideValue] END) AS [HolidayCardCount],
               MAX(CASE WHEN x.[FieldName] = N'RecognizedCardCount' THEN x.[OverrideValue] END) AS [RecognizedCardCount]
        FROM [dbo].[Ta_TimecardDayOverrides] x
        WHERE x.[TimecardDayId] = d.[Id] AND x.[IsActive] = 1
    ) o
    CROSS APPLY (
        SELECT o.[OverrideCount],
               COALESCE(CONVERT(INT, o.[WorkingMinutes]), d.[WorkingMinutes]) AS [WorkingMinutes],
               COALESCE(CONVERT(INT, o.[NonOtMinutes]), d.[NonOtMinutes]) AS [NonOtMinutes],
               COALESCE(CONVERT(INT, o.[PaidLeaveMinutes]), d.[PaidLeaveMinutes]) AS [PaidLeaveMinutes],
               COALESCE(CONVERT(INT, o.[UnpaidLeaveMinutes]), d.[UnpaidLeaveMinutes]) AS [UnpaidLeaveMinutes],
               COALESCE(CONVERT(INT, o.[SocialInsuranceLeaveMinutes]), d.[SocialInsuranceLeaveMinutes]) AS [SocialInsuranceLeaveMinutes],
               COALESCE(CONVERT(INT, o.[MissionMinutes]), d.[MissionMinutes]) AS [MissionMinutes],
               COALESCE(CONVERT(INT, o.[AbsentMinutes]), d.[AbsentMinutes]) AS [AbsentMinutes],
               COALESCE(CONVERT(INT, o.[NightMinutes]), d.[NightMinutes]) AS [NightMinutes],
               COALESCE(CONVERT(INT, o.[NightNonOtMinutes]), d.[NightNonOtMinutes]) AS [NightNonOtMinutes],
               COALESCE(CONVERT(INT, o.[CalculatedLateMinutes]), d.[CalculatedLateMinutes]) AS [CalculatedLateMinutes],
               COALESCE(CONVERT(INT, o.[CalculatedEarlyMinutes]), d.[CalculatedEarlyMinutes]) AS [CalculatedEarlyMinutes],
               COALESCE(CONVERT(INT, o.[Ot1Minutes]), d.[Ot1Minutes]) AS [Ot1Minutes],
               COALESCE(CONVERT(INT, o.[Ot2Minutes]), d.[Ot2Minutes]) AS [Ot2Minutes],
               COALESCE(CONVERT(INT, o.[Ot3Minutes]), d.[Ot3Minutes]) AS [Ot3Minutes],
               COALESCE(CONVERT(INT, o.[Ot4Minutes]), d.[Ot4Minutes]) AS [Ot4Minutes],
               COALESCE(CONVERT(INT, o.[Ot5Minutes]), d.[Ot5Minutes]) AS [Ot5Minutes],
               COALESCE(CONVERT(INT, o.[Ot6Minutes]), d.[Ot6Minutes]) AS [Ot6Minutes],
               COALESCE(CONVERT(INT, o.[Ot7Minutes]), d.[Ot7Minutes]) AS [Ot7Minutes],
               COALESCE(CONVERT(INT, o.[Ot8Minutes]), d.[Ot8Minutes]) AS [Ot8Minutes],
               COALESCE(CONVERT(INT, o.[Ot9Minutes]), d.[Ot9Minutes]) AS [Ot9Minutes],
               COALESCE(CONVERT(INT, o.[Ot10Minutes]), d.[Ot10Minutes]) AS [Ot10Minutes],
               COALESCE(CONVERT(INT, o.[OtCompOffMinutes]), d.[OtCompOffMinutes]) AS [OtCompOffMinutes],
               CONVERT(DECIMAL(6,3), COALESCE(o.[WorkingCardCount], d.[WorkingCardCount])) AS [WorkingCardCount],
               CONVERT(DECIMAL(6,3), COALESCE(o.[LeavePaidCardCount], d.[LeavePaidCardCount])) AS [LeavePaidCardCount],
               CONVERT(DECIMAL(6,3), COALESCE(o.[LeaveUnpaidCardCount], d.[LeaveUnpaidCardCount])) AS [LeaveUnpaidCardCount],
               CONVERT(DECIMAL(6,3), COALESCE(o.[LeaveSocialInsuranceCardCount], d.[LeaveSocialInsuranceCardCount])) AS [LeaveSocialInsuranceCardCount],
               CONVERT(DECIMAL(6,3), COALESCE(o.[MissionCardCount], d.[MissionCardCount])) AS [MissionCardCount],
               CONVERT(DECIMAL(6,3), COALESCE(o.[AbsentCardCount], d.[AbsentCardCount])) AS [AbsentCardCount],
               -- Công lễ: cột engine Ta_TimecardDays.HolidayCardCount (T15, migration 0133).
               CONVERT(DECIMAL(6,3), COALESCE(o.[HolidayCardCount], d.[HolidayCardCount])) AS [HolidayCardCount],
               -- Công được hưởng = Working + LeavePaid + Mission + Holiday (engine 0127 / 0133). Sửa tay trực tiếp thì thắng; không thì
               -- giá trị engine cộng phần chênh của các thành phần đã sửa tay — sửa "Công làm việc" 0,99 → 1 thì công hưởng cũng +0,01.
               CONVERT(DECIMAL(6,3), COALESCE(o.[RecognizedCardCount],
                   d.[RecognizedCardCount]
                   + COALESCE(o.[WorkingCardCount] - d.[WorkingCardCount], 0)
                   + COALESCE(o.[LeavePaidCardCount] - d.[LeavePaidCardCount], 0)
                   + COALESCE(o.[MissionCardCount] - d.[MissionCardCount], 0)
                   + COALESCE(o.[HolidayCardCount] - d.[HolidayCardCount], 0))) AS [RecognizedCardCount]
    ) e
    WHERE d.[Id] = @TimecardDayId;
GO

PRINT '--- Migration 20261205_0151 completed ---';
GO
