-- =========================================================================
-- MIGRATION: 20261205_0109_TaTimecardDayRead.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T11)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §7 (Bảng công)
-- Mô tả:
--   sp_Ta_Timecard_Day_GetList — ngày công đã lưu của MỘT nhân viên trong khoảng ngày (tối đa 62 ngày), theo thứ tự ngày.
--   Trả giá trị engine (chưa áp sửa tay); không trả dòng đã xoá mềm.
-- Phạm vi: fail-closed theo pháp nhân CỦA TỪNG DÒNG — chỉ trả dòng mà @CurrentUserId đang hoạt động và có quyền
--          ta.timecard.view tại pháp nhân của dòng đó. @CurrentUserId NULL / không tồn tại / bị khoá → không có dòng nào.
-- Phụ thuộc: 0098 (Ta_TimecardDays), 0100 (fn_Ta_CanSee).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL. Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0109: TA timecard day read procedure ---';
GO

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
           d.[MissionCardCount], d.[AbsentCardCount], d.[RecognizedCardCount],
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

PRINT '--- Migration 20261205_0109 completed ---';
GO
