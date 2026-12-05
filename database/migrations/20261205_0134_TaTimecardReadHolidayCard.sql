-- =========================================================================
-- MIGRATION: 20261205_0134_TaTimecardReadHolidayCard.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T15 — phần tiếp nối sau T16)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §7 (Bảng công), §9.2 (Công lễ); Q-HOL-3 (cột riêng, đã gồm trong công hưởng)
-- Mô tả: phía đọc bảng công đọc cột công lễ thật Ta_TimecardDays.HolidayCardCount (thêm ở 0133). Phát hành lại, thân
--        giống hệt bản mới nhất, chỉ đổi đúng phần công lễ:
--   fn_Ta_Timecard_DayEffective    (bản 0121) công lễ hiệu lực = sửa tay nếu có, không thì cột engine (trước: 0).
--   sp_Ta_Timecard_Day_GetList     (bản 0109) trả thêm cột HolidayCardCount.
--   sp_Ta_Timecard_Day_GetDetail   (bản 0121) result set 1 (giá trị engine) trả thêm HolidayCardCount — nếu không, cột
--                                  "bộ tính công" của ngăn chi tiết đọc 0 và báo công lễ là "đã sửa tay".
--   sp_Ta_Timecard_Grid_GetPaged đọc công lễ qua fn_Ta_Timecard_DayEffective nên không phải đổi.
-- Phụ thuộc: 0109, 0121, 0133.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL. Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0134: TA timecard read — holiday card column ---';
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
               CONVERT(DECIMAL(6,3), COALESCE(o.[RecognizedCardCount], d.[RecognizedCardCount])) AS [RecognizedCardCount]
    ) e
    WHERE d.[Id] = @TimecardDayId;
GO

-- =========================================================================
-- Ngày công đã lưu của một nhân viên (bản 0109 + HolidayCardCount)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Day_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT d.[Id], d.[EmployeeId], d.[WorkDate], d.[LegalEntityId], d.[PeriodId], d.[OrgUnitId], d.[BranchId],
           d.[DailyPatternId], d.[ShiftId], d.[ShiftName], d.[DayType], d.[HolidayName],
           d.[FirstIn], d.[LastOut], d.[LogPairsJson],
           d.[RequiredMinutes], d.[RawLogMinutes], d.[WorkingMinutes], d.[NonOtMinutes],
           d.[LeaveMinutes], d.[PaidLeaveMinutes], d.[UnpaidLeaveMinutes], d.[SocialInsuranceLeaveMinutes],
           d.[MissionMinutes], d.[AbsentMinutes], d.[TotalMinutesForCardCount], d.[NightMinutes], d.[NightNonOtMinutes],
           d.[RealLateMinutes], d.[CalculatedLateMinutes], d.[RealEarlyMinutes], d.[CalculatedEarlyMinutes],
           d.[OtRealMinutes], d.[OtApprovedMinutes],
           d.[Ot1Minutes], d.[Ot2Minutes], d.[Ot3Minutes], d.[Ot4Minutes], d.[Ot5Minutes],
           d.[Ot6Minutes], d.[Ot7Minutes], d.[Ot8Minutes], d.[Ot9Minutes], d.[Ot10Minutes], d.[OtCompOffMinutes],
           d.[ShiftCardCount], d.[WorkingCardCount], d.[LeavePaidCardCount], d.[LeaveUnpaidCardCount], d.[LeaveSocialInsuranceCardCount],
           d.[MissionCardCount], d.[AbsentCardCount], d.[HolidayCardCount], d.[RecognizedCardCount],
           d.[CalculationStatus], d.[DebugNote], d.[HasOverlapConflict], d.[HasOutOfZoneLog], d.[HasOverride],
           d.[CalculatedAtUtc], d.[UpdatedAtUtc], d.[RowVersion]
    FROM [dbo].[Ta_TimecardDays] d
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', d.[LegalEntityId]) v
    WHERE d.[EmployeeId] = @EmployeeId
      AND d.[IsDeleted] = 0
      AND d.[WorkDate] >= @FromDate AND d.[WorkDate] <= @ToDate
      AND DATEDIFF(DAY, @FromDate, @ToDate) <= 61      -- tối đa 62 ngày; tham số NULL → không có dòng nào
    ORDER BY d.[WorkDate];
END;
GO

-- =========================================================================
-- Chi tiết một ngày công
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Day_GetDetail]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER = NULL,
    @WorkDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Dòng ngày công mà user được xem (quyền tại pháp nhân của dòng); không thấy → cả 4 result set rỗng.
    DECLARE @DayId UNIQUEIDENTIFIER =
        (SELECT d.[Id]
         FROM [dbo].[Ta_TimecardDays] d
         CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', d.[LegalEntityId]) v
         WHERE d.[EmployeeId] = @EmployeeId AND d.[WorkDate] = @WorkDate AND d.[IsDeleted] = 0);

    -- (1) Giá trị engine + thông tin nhân viên
    SELECT d.[Id], d.[EmployeeId], d.[WorkDate], d.[LegalEntityId], d.[PeriodId], d.[OrgUnitId], d.[BranchId],
           d.[DailyPatternId], d.[ShiftId], d.[ShiftName], d.[DayType], d.[HolidayName],
           d.[FirstIn], d.[LastOut], d.[LogPairsJson],
           d.[RequiredMinutes], d.[RawLogMinutes], d.[WorkingMinutes], d.[NonOtMinutes],
           d.[LeaveMinutes], d.[PaidLeaveMinutes], d.[UnpaidLeaveMinutes], d.[SocialInsuranceLeaveMinutes],
           d.[MissionMinutes], d.[AbsentMinutes], d.[TotalMinutesForCardCount], d.[NightMinutes], d.[NightNonOtMinutes],
           d.[RealLateMinutes], d.[CalculatedLateMinutes], d.[RealEarlyMinutes], d.[CalculatedEarlyMinutes],
           d.[OtRealMinutes], d.[OtApprovedMinutes],
           d.[Ot1Minutes], d.[Ot2Minutes], d.[Ot3Minutes], d.[Ot4Minutes], d.[Ot5Minutes],
           d.[Ot6Minutes], d.[Ot7Minutes], d.[Ot8Minutes], d.[Ot9Minutes], d.[Ot10Minutes], d.[OtCompOffMinutes],
           d.[ShiftCardCount], d.[WorkingCardCount], d.[LeavePaidCardCount], d.[LeaveUnpaidCardCount], d.[LeaveSocialInsuranceCardCount],
           d.[MissionCardCount], d.[AbsentCardCount], d.[HolidayCardCount], d.[RecognizedCardCount],
           d.[CalculationStatus], d.[DebugNote], d.[HasOverlapConflict], d.[HasOutOfZoneLog], d.[HasOverride],
           d.[CalculatedAtUtc], d.[UpdatedAtUtc], d.[RowVersion],
           e.[EmployeeCode], LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           le.[Name] AS [LegalEntityName], ou.[Name] AS [OrgUnitName]
    FROM [dbo].[Ta_TimecardDays] d
    JOIN [dbo].[Hrm_Employees] e ON e.[Id] = d.[EmployeeId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = d.[LegalEntityId]
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = d.[OrgUnitId]
    WHERE d.[Id] = @DayId;

    -- (2) Giá trị hiệu lực
    SELECT ev.[WorkingMinutes], ev.[NonOtMinutes], ev.[LeaveMinutes], ev.[PaidLeaveMinutes], ev.[UnpaidLeaveMinutes], ev.[SocialInsuranceLeaveMinutes],
           ev.[MissionMinutes], ev.[AbsentMinutes], ev.[NightMinutes], ev.[NightNonOtMinutes],
           ev.[CalculatedLateMinutes], ev.[CalculatedEarlyMinutes],
           ev.[Ot1Minutes], ev.[Ot2Minutes], ev.[Ot3Minutes], ev.[Ot4Minutes], ev.[Ot5Minutes],
           ev.[Ot6Minutes], ev.[Ot7Minutes], ev.[Ot8Minutes], ev.[Ot9Minutes], ev.[Ot10Minutes], ev.[TotalOtMinutes], ev.[OtCompOffMinutes],
           ev.[WorkingCardCount], ev.[LeavePaidCardCount], ev.[LeaveUnpaidCardCount], ev.[LeaveSocialInsuranceCardCount],
           ev.[MissionCardCount], ev.[AbsentCardCount], ev.[HolidayCardCount], ev.[RecognizedCardCount]
    FROM [dbo].[fn_Ta_Timecard_DayEffective](@DayId) ev;

    -- (3) Sửa tay đang hiệu lực
    SELECT o.[Id], o.[FieldName], o.[OverrideValue], o.[Reason], o.[CreatedByUserId], u.[FullName] AS [CreatedByName], o.[CreatedAtUtc]
    FROM [dbo].[Ta_TimecardDayOverrides] o
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = o.[CreatedByUserId]
    WHERE o.[TimecardDayId] = @DayId AND o.[IsActive] = 1
    ORDER BY o.[FieldName];

    -- (4) Lần tính công đã ghi dòng này
    SELECT r.[Id], r.[Trigger], r.[Status], r.[FromDate], r.[ToDate], r.[EmployeeCount], r.[DayRowCount],
           r.[StartedAtUtc], r.[FinishedAtUtc], r.[DurationMs], r.[RequestedByUserId], u.[FullName] AS [RequestedByName]
    FROM [dbo].[Ta_TimecardDays] d
    JOIN [dbo].[Ta_CalcRuns] r ON r.[Id] = d.[CalcRunId]
    LEFT JOIN [dbo].[Identity_Users] u ON u.[Id] = r.[RequestedByUserId]
    WHERE d.[Id] = @DayId;
END;
GO

PRINT '--- Migration 20261205_0134 completed ---';
GO
