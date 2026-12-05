-- =========================================================================
-- MIGRATION: 20261205_0121_TaTimecardGridRead.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T16 "Bảng công tháng + ngăn chi tiết ngày")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §3.5 (giá trị hiệu lực), §7 (Bảng công), §8
-- Mô tả:
--   fn_Ta_Timecard_DayEffective      GIÁ TRỊ HIỆU LỰC của một ngày công = sửa tay đang hiệu lực (Ta_TimecardDayOverrides,
--                                    IsActive = 1) nếu có, ngược lại giá trị engine (D11). MỌI nơi đọc bảng công để hiển thị /
--                                    xuất / chuyển lương dùng hàm này — không tự COALESCE lại ở từng thủ tục.
--                                    TotalOtMinutes = tổng 10 mức OT hiệu lực (bảng không có cột tổng OT).
--                                    HolidayCardCount (công lễ): bảng chưa có cột lưu (T15 thêm) → hàm trả 0; T15 phát hành lại
--                                    hàm này để đọc cột thật, các thủ tục bên dưới không phải đổi.
--   sp_Ta_Timecard_Grid_GetPaged     lưới bảng công: mỗi dòng 1 nhân viên, các ngày trong khoảng nằm ở cột DaysJson
--                                    (FOR JSON, khóa camelCase, bỏ khóa NULL), kèm tổng theo nhân viên. Phân trang THEO NHÂN VIÊN.
--                                    Lọc: pháp nhân, đơn vị (gồm cả đơn vị con), từ khóa (mã / tên). Sắp xếp theo whitelist.
--   sp_Ta_Timecard_Day_GetDetail     chi tiết MỘT ngày công của một nhân viên: 4 result set —
--                                    (1) dòng engine + thông tin nhân viên, (2) giá trị hiệu lực, (3) các sửa tay đang hiệu lực,
--                                    (4) lần tính công đã ghi dòng này (cho tab Debug — Application chỉ trả khi có quyền manage).
-- Nhân viên được liệt kê ở lưới: như bảng phân ca (0103) — chưa xóa, có hợp đồng giao với khoảng ngày; chưa có dòng hợp đồng
--   nào thì lấy theo trạng thái hồ sơ khác 'Resigned'. Nhân viên chưa được tính công vẫn có dòng (không có ngày nào).
-- Phạm vi (fail-closed): nhân viên chỉ hiện khi @CurrentUserId đang hoạt động và có quyền ta.timecard.view tại pháp nhân của
--   nhân viên; TỪNG ngày công chỉ hiện khi có quyền đó tại pháp nhân CỦA DÒNG NGÀY. NULL / không tồn tại / bị khóa → không có gì.
--   Khoảng ngày tối đa 62 ngày (bằng giới hạn của engine và của kỳ công).
-- Phụ thuộc: 0098 (Ta_TimecardDays, Ta_TimecardDayOverrides, Ta_CalcRuns), 0100 (fn_Ta_CanSee).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL (sắp xếp theo whitelist). Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0121: TA timecard grid + day detail read ---';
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
               -- Công lễ: chưa có cột engine (T15) → 0 khi không sửa tay.
               CONVERT(DECIMAL(6,3), COALESCE(o.[HolidayCardCount], 0)) AS [HolidayCardCount],
               CONVERT(DECIMAL(6,3), COALESCE(o.[RecognizedCardCount], d.[RecognizedCardCount])) AS [RecognizedCardCount]
    ) e
    WHERE d.[Id] = @TimecardDayId;
GO

-- =========================================================================
-- Lưới bảng công (nhân viên × ngày)
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Grid_GetPaged]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @LegalEntityId UNIQUEIDENTIFIER = NULL,
    @OrgUnitId UNIQUEIDENTIFIER = NULL,          -- gồm cả đơn vị con
    @SearchTerm NVARCHAR(100) = NULL,            -- mã / tên nhân viên
    @FromDate DATE = NULL,
    @ToDate DATE = NULL,                         -- tối đa 62 ngày
    @SortBy NVARCHAR(50) = NULL,                 -- EmployeeCode | EmployeeName | OrgUnitName; khác → đơn vị rồi mã nhân viên
    @SortOrder NVARCHAR(10) = NULL,
    @PageNumber INT = 1,
    @PageSize INT = 25,
    @TotalCount INT = 0 OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET @TotalCount = 0;
    IF @FromDate IS NULL OR @ToDate IS NULL OR @ToDate < @FromDate OR DATEDIFF(DAY, @FromDate, @ToDate) > 61
    BEGIN
        SET @FromDate = NULL;                    -- khoảng ngày sai → không có nhân viên nào (vẫn trả đủ cột)
        SET @ToDate = NULL;
    END;
    IF @PageNumber IS NULL OR @PageNumber < 1 SET @PageNumber = 1;
    IF @PageSize IS NULL OR @PageSize < 1 SET @PageSize = 25;
    IF @PageSize > 100 SET @PageSize = 100;
    DECLARE @Search NVARCHAR(102) = CASE WHEN NULLIF(LTRIM(RTRIM(@SearchTerm)), N'') IS NULL THEN NULL ELSE N'%' + LTRIM(RTRIM(@SearchTerm)) + N'%' END;
    DECLARE @Dir NVARCHAR(4) = CASE WHEN UPPER(ISNULL(@SortOrder, N'')) = N'DESC' THEN N'DESC' ELSE N'ASC' END;

    -- Đơn vị được chọn + toàn bộ đơn vị con
    DECLARE @Units TABLE ([Id] UNIQUEIDENTIFIER PRIMARY KEY);
    IF @OrgUnitId IS NOT NULL
    BEGIN
        ;WITH tree AS (
            SELECT u.[Id], 0 AS [Depth] FROM [dbo].[Org_Units] u WHERE u.[Id] = @OrgUnitId
            UNION ALL
            SELECT c.[Id], t.[Depth] + 1 FROM [dbo].[Org_Units] c JOIN tree t ON c.[ParentOrgUnitId] = t.[Id] WHERE t.[Depth] < 30
        )
        INSERT @Units ([Id]) SELECT DISTINCT [Id] FROM tree;
    END;

    SELECT e.[Id] AS [EmployeeId], e.[EmployeeCode],
           LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))) AS [EmployeeName],
           e.[LegalEntityId], le.[Name] AS [LegalEntityName],
           wa.[OrgUnitId], COALESCE(ou.[Name], wa.[DepartmentName], e.[Department]) AS [OrgUnitName],
           COALESCE(wa.[PositionTitle], e.[JobTitle]) AS [JobTitle]
    INTO #emp
    FROM [dbo].[Hrm_Employees] e
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = e.[LegalEntityId]
    LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
    OUTER APPLY (SELECT TOP (1) w.[OrgUnitId], w.[DepartmentName], w.[PositionTitle]
                 FROM [dbo].[Hrm_WorkAssignments] w
                 WHERE w.[EmployeeId] = e.[Id] AND w.[EffectiveFrom] <= @ToDate AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @FromDate)
                 ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC) wa
    LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', e.[LegalEntityId]) v
    WHERE e.[IsDeleted] = 0
      AND @FromDate IS NOT NULL
      AND (EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x
                   WHERE x.[EmployeeId] = e.[Id] AND x.[StartDate] <= @ToDate AND (x.[EndDate] IS NULL OR x.[EndDate] >= @FromDate))
           OR (NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x WHERE x.[EmployeeId] = e.[Id]) AND e.[Status] <> N'Resigned'))
      AND (@LegalEntityId IS NULL OR e.[LegalEntityId] = @LegalEntityId)
      AND (@OrgUnitId IS NULL OR wa.[OrgUnitId] IN (SELECT u.[Id] FROM @Units u))
      AND (@Search IS NULL OR e.[EmployeeCode] LIKE @Search OR pp.[LastName] + N' ' + pp.[FirstName] LIKE @Search);

    SELECT @TotalCount = COUNT(1) FROM #emp;

    -- Trang nhân viên (thứ tự theo whitelist; [EmployeeId] là khóa phụ cuối để trang không xáo trộn)
    SELECT p.*
    INTO #page
    FROM (
        SELECT * FROM #emp
        ORDER BY
            CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN [EmployeeCode] END ASC,
            CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN [EmployeeCode] END DESC,
            CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN [EmployeeName] END ASC,
            CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN [EmployeeName] END DESC,
            CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN [OrgUnitName] END DESC,
            [OrgUnitName], [EmployeeCode], [EmployeeId]
        OFFSET (@PageNumber - 1) * @PageSize ROWS FETCH NEXT @PageSize ROWS ONLY
    ) p;

    -- Ngày công của các nhân viên trong trang, đã áp giá trị hiệu lực; chỉ ngày thuộc pháp nhân user được xem.
    SELECT d.[Id], d.[EmployeeId], d.[WorkDate], d.[DayType], d.[HolidayName], d.[ShiftName], d.[FirstIn], d.[LastOut],
           d.[CalculationStatus], d.[HasOverlapConflict], d.[HasOutOfZoneLog],
           CONVERT(BIT, CASE WHEN ev.[OverrideCount] > 0 THEN 1 ELSE 0 END) AS [HasOverride],
           ev.[WorkingMinutes], ev.[NightMinutes], ev.[CalculatedLateMinutes], ev.[CalculatedEarlyMinutes],
           ev.[TotalOtMinutes], ev.[OtCompOffMinutes],
           ev.[WorkingCardCount], ev.[LeavePaidCardCount], ev.[LeaveUnpaidCardCount], ev.[LeaveSocialInsuranceCardCount],
           ev.[MissionCardCount], ev.[AbsentCardCount], ev.[HolidayCardCount], ev.[RecognizedCardCount]
    INTO #day
    FROM #page p
    JOIN [dbo].[Ta_TimecardDays] d ON d.[EmployeeId] = p.[EmployeeId] AND d.[WorkDate] >= @FromDate AND d.[WorkDate] <= @ToDate AND d.[IsDeleted] = 0
    CROSS APPLY [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.view', d.[LegalEntityId]) v
    CROSS APPLY [dbo].[fn_Ta_Timecard_DayEffective](d.[Id]) ev;

    SELECT p.[EmployeeId], p.[EmployeeCode], p.[EmployeeName], p.[LegalEntityId], p.[LegalEntityName],
           p.[OrgUnitId], p.[OrgUnitName], p.[JobTitle],
           ISNULL(t.[DayCount], 0) AS [DayCount],
           ISNULL(t.[WorkingCardCount], 0) AS [TotalWorkingCardCount],
           ISNULL(t.[LeavePaidCardCount], 0) AS [TotalLeavePaidCardCount],
           ISNULL(t.[LeaveUnpaidCardCount], 0) AS [TotalLeaveUnpaidCardCount],
           ISNULL(t.[LeaveSocialInsuranceCardCount], 0) AS [TotalLeaveSocialInsuranceCardCount],
           ISNULL(t.[MissionCardCount], 0) AS [TotalMissionCardCount],
           ISNULL(t.[AbsentCardCount], 0) AS [TotalAbsentCardCount],
           ISNULL(t.[HolidayCardCount], 0) AS [TotalHolidayCardCount],
           ISNULL(t.[RecognizedCardCount], 0) AS [TotalRecognizedCardCount],
           ISNULL(t.[LateMinutes], 0) AS [TotalLateMinutes],
           ISNULL(t.[EarlyMinutes], 0) AS [TotalEarlyMinutes],
           ISNULL(t.[OtMinutes], 0) AS [TotalOtMinutes],
           ISNULL(t.[OtCompOffMinutes], 0) AS [TotalOtCompOffMinutes],
           ISNULL(t.[NightMinutes], 0) AS [TotalNightMinutes],
           ISNULL(t.[IssueDayCount], 0) AS [IssueDayCount],
           (SELECT x.[Id] AS [id], x.[WorkDate] AS [workDate], x.[DayType] AS [dayType], x.[HolidayName] AS [holidayName],
                   x.[ShiftName] AS [shiftName], x.[FirstIn] AS [firstIn], x.[LastOut] AS [lastOut],
                   x.[CalculationStatus] AS [calculationStatus], x.[HasOverride] AS [hasOverride],
                   x.[HasOverlapConflict] AS [hasOverlapConflict], x.[HasOutOfZoneLog] AS [hasOutOfZoneLog],
                   x.[WorkingMinutes] AS [workingMinutes], x.[CalculatedLateMinutes] AS [lateMinutes], x.[CalculatedEarlyMinutes] AS [earlyMinutes],
                   x.[TotalOtMinutes] AS [otMinutes],
                   x.[WorkingCardCount] AS [workingCardCount],
                   x.[LeavePaidCardCount] AS [leavePaidCardCount], x.[LeaveUnpaidCardCount] AS [leaveUnpaidCardCount],
                   x.[LeaveSocialInsuranceCardCount] AS [leaveSocialInsuranceCardCount],
                   x.[MissionCardCount] AS [missionCardCount], x.[AbsentCardCount] AS [absentCardCount],
                   x.[HolidayCardCount] AS [holidayCardCount], x.[RecognizedCardCount] AS [recognizedCardCount]
            FROM #day x
            WHERE x.[EmployeeId] = p.[EmployeeId]
            ORDER BY x.[WorkDate]
            FOR JSON PATH) AS [DaysJson]
    FROM #page p
    LEFT JOIN (SELECT x.[EmployeeId], COUNT(1) AS [DayCount],
                      SUM(x.[WorkingCardCount]) AS [WorkingCardCount], SUM(x.[LeavePaidCardCount]) AS [LeavePaidCardCount],
                      SUM(x.[LeaveUnpaidCardCount]) AS [LeaveUnpaidCardCount], SUM(x.[LeaveSocialInsuranceCardCount]) AS [LeaveSocialInsuranceCardCount],
                      SUM(x.[MissionCardCount]) AS [MissionCardCount], SUM(x.[AbsentCardCount]) AS [AbsentCardCount],
                      SUM(x.[HolidayCardCount]) AS [HolidayCardCount], SUM(x.[RecognizedCardCount]) AS [RecognizedCardCount],
                      SUM(x.[CalculatedLateMinutes]) AS [LateMinutes], SUM(x.[CalculatedEarlyMinutes]) AS [EarlyMinutes],
                      SUM(x.[TotalOtMinutes]) AS [OtMinutes], SUM(x.[OtCompOffMinutes]) AS [OtCompOffMinutes], SUM(x.[NightMinutes]) AS [NightMinutes],
                      SUM(CASE WHEN x.[CalculationStatus] IS NOT NULL AND x.[CalculationStatus] <> N'Exempt' THEN 1 ELSE 0 END) AS [IssueDayCount]
               FROM #day x GROUP BY x.[EmployeeId]) t ON t.[EmployeeId] = p.[EmployeeId]
    ORDER BY
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'ASC' THEN p.[EmployeeCode] END ASC,
        CASE WHEN @SortBy = N'EmployeeCode' AND @Dir = N'DESC' THEN p.[EmployeeCode] END DESC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'ASC' THEN p.[EmployeeName] END ASC,
        CASE WHEN @SortBy = N'EmployeeName' AND @Dir = N'DESC' THEN p.[EmployeeName] END DESC,
        CASE WHEN @SortBy = N'OrgUnitName' AND @Dir = N'DESC' THEN p.[OrgUnitName] END DESC,
        p.[OrgUnitName], p.[EmployeeCode], p.[EmployeeId];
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
           d.[MissionCardCount], d.[AbsentCardCount], d.[RecognizedCardCount],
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

PRINT '--- Migration 20261205_0121 completed ---';
GO
