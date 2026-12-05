-- =========================================================================
-- MIGRATION: 20261205_0139_TaLogMineGet.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-2, ticket T07 — màn tự phục vụ "Công của tôi")
-- Mô tả: sp_Ta_Log_Mine_Get — lịch, công đã tính và log chấm công của CHÍNH người đăng nhập trong một khoảng ngày.
--        Ba tập kết quả:
--          1. Nhân viên (0 hoặc 1 dòng): mã, tên, pháp nhân, hồ sơ chấm công (có hồ sơ chưa, được check-in web không, miễn chấm công).
--          2. Mỗi ngày của khoảng một dòng: lịch đã resolve (fn_Ta_ResolveSchedule — cùng nguồn với màn lịch làm việc và engine)
--             + giá trị hiệu lực của bảng công nếu ngày đã được tính (fn_Ta_Timecard_DayEffective — "sửa tay ?? engine", T16).
--          3. Log trong khoảng (kể cả log đã hủy, kèm lý do), giờ tăng dần.
-- Phạm vi: TỰ PHỤC VỤ, FAIL-CLOSED — thủ tục KHÔNG nhận mã nhân viên: nhân viên = Hrm_Employees.[UserId] = @CurrentUserId
--        (chưa xóa) và tài khoản đang hoạt động. @CurrentUserId NULL / tài khoản bị khóa / chưa gắn nhân viên => cả ba tập rỗng.
--        Không cần quyền ta.* (spec §6: nhân viên xem lịch, log, bảng công của chính mình).
-- Khoảng ngày: thiếu / đảo ngược => tập 2 và 3 rỗng; dài quá 62 ngày => cắt còn 62 ngày (validator của API đã chặn trước).
-- Phụ thuộc: 0098 (Ta_AttendanceLogs, Ta_EmployeeTimeProfiles, Ta_Devices, Ta_TimecardDays), 0101 (fn_Ta_ResolveSchedule),
--        0121 (fn_Ta_Timecard_DayEffective). Index dùng: (EmployeeId, LogTime) của Ta_AttendanceLogs, UQ (EmployeeId, WorkDate)
--        của Ta_TimecardDays.
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL, không đổi schema, không seed.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Log_Mine_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @FromDate DATE = NULL,
    @ToDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @EmployeeId UNIQUEIDENTIFIER = NULL;
    IF @CurrentUserId IS NOT NULL
       AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
        SELECT TOP (1) @EmployeeId = e.[Id]
        FROM [dbo].[Hrm_Employees] e
        WHERE e.[UserId] = @CurrentUserId AND e.[IsDeleted] = 0
        ORDER BY e.[Id];

    IF DATEDIFF(DAY, @FromDate, @ToDate) > 61
        SET @ToDate = DATEADD(DAY, 61, @FromDate);
    DECLARE @HasRange BIT = CASE WHEN @FromDate IS NOT NULL AND @ToDate IS NOT NULL AND @ToDate >= @FromDate THEN 1 ELSE 0 END;

    -- 1. Nhân viên của người đăng nhập
    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           CAST(CASE WHEN p.[Id] IS NULL THEN 0 ELSE 1 END AS BIT) AS [HasProfile],
           CAST(ISNULL(p.[WebCheckInAllowed], 0) AS BIT) AS [WebCheckInAllowed],
           CAST(ISNULL(p.[IsAttendanceExempt], 0) AS BIT) AS [IsAttendanceExempt]
    FROM [dbo].[Hrm_Employees] e
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    LEFT JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Ta_EmployeeTimeProfiles] p ON p.[EmployeeId] = e.[Id]
    WHERE e.[Id] = @EmployeeId;

    -- 2. Mỗi ngày của khoảng: lịch + công đã tính (giá trị hiệu lực)
    SELECT CAST(s.[WorkDate] AS DATE) AS [WorkDate], s.[HasEmployment], s.[DayType],
           s.[ShiftCode], s.[ShiftName], s.[StartOffsetMinutes], s.[EndOffsetMinutes],
           s.[HolidayName], CAST(s.[IsCompensatoryWorkingDay] AS BIT) AS [IsCompensatoryWorkingDay],
           CAST(CASE WHEN d.[Id] IS NULL THEN 0 ELSE 1 END AS BIT) AS [IsCalculated],
           d.[CalculationStatus], d.[FirstIn], d.[LastOut],
           CAST(x.[RecognizedCardCount] AS DECIMAL(9,3)) AS [RecognizedCardCount],
           CAST(x.[CalculatedLateMinutes] AS INT) AS [LateMinutes],
           CAST(x.[CalculatedEarlyMinutes] AS INT) AS [EarlyMinutes]
    FROM [dbo].[fn_Ta_ResolveSchedule](@EmployeeId, @FromDate, @ToDate) s
    LEFT JOIN [dbo].[Ta_TimecardDays] d ON d.[EmployeeId] = @EmployeeId AND d.[WorkDate] = s.[WorkDate] AND d.[IsDeleted] = 0
    OUTER APPLY [dbo].[fn_Ta_Timecard_DayEffective](d.[Id]) x
    WHERE @EmployeeId IS NOT NULL AND @HasRange = 1
    ORDER BY s.[WorkDate];

    -- 3. Log trong khoảng (giờ địa phương), kể cả log đã hủy
    SELECT l.[Id], l.[LogTime], l.[Source], l.[Status], l.[IsOutOfZone], dv.[Name] AS [DeviceName], l.[VoidReason]
    FROM [dbo].[Ta_AttendanceLogs] l
    LEFT JOIN [dbo].[Ta_Devices] dv ON dv.[Id] = l.[DeviceId]
    WHERE @EmployeeId IS NOT NULL AND @HasRange = 1
      AND l.[EmployeeId] = @EmployeeId
      AND l.[LogTime] >= CAST(@FromDate AS DATETIME2(0))
      AND l.[LogTime] < DATEADD(DAY, 1, CAST(@ToDate AS DATETIME2(0)))
    ORDER BY l.[LogTime], l.[Id];
END;
GO

PRINT '--- Migration 20261205_0139 completed ---';
GO
