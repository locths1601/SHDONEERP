-- =========================================================================
-- MIGRATION: 20261205_0171_TaTimecardPeriodSummary.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-5, ticket T36 — xuất Excel tổng hợp công + payroll-feed)
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §7 (GET timecards/export, GET payroll-feed — TA-DEC-08), §6 (ta.timecard.export)
-- Mô tả: sp_Ta_Timecard_PeriodSummary_Get — tổng hợp công theo nhân viên của MỘT kỳ công, 3 result set:
--   (1) kỳ (0 dòng khi kỳ không tồn tại) + CanExport (người gọi có ta.timecard.export tại pháp nhân của kỳ) + EmployeeCount;
--   (2) một dòng một nhân viên; (3) phút OT trả lương theo (nhân viên, mức, hệ số).
--   Dòng (2) và (3) chỉ có khi CanExport = 1 và EmployeeCount <= @MaxRows (vượt thì không trả dòng nào — không cắt bớt).
-- Quy tắc con số (đều là GIÁ TRỊ HIỆU LỰC: đọc qua fn_Ta_Timecard_DayEffective, nơi duy nhất áp "sửa tay ?? engine"):
--   - Ngày thuộc kỳ = Ta_TimecardDays.PeriodId = kỳ (engine gắn PeriodId; tạo kỳ gắn các dòng sẵn có — T30), không xoá mềm.
--   - Nhân viên = có ngày công trong kỳ, HOẶC thuộc pháp nhân của kỳ và có hợp đồng giao với khoảng ngày của kỳ (như lưới, 0121)
--     — nhân viên chưa được tính công vẫn có dòng toàn số 0 để lương không bỏ sót.
--   - Giờ làm việc thường = NonOtMinutes của ngày BẮT BUỘC (RequiredMinutes > 0) KHÔNG phải lễ. Đi làm ngày lễ / ngày không bắt
--     buộc không sinh giờ thường được trả, chỉ trả qua OT đã duyệt (Q-HOL-1 / A5 của chủ sản phẩm; A24).
--   - Giờ đêm = NightMinutes, trừ NightNonOtMinutes của ngày lễ / ngày không bắt buộc (cùng lý do; giờ đêm trong OT vẫn tính).
--   - OT: Ot1..Ot10 là phút TRẢ LƯƠNG (OT nghỉ bù nằm riêng ở OtCompOffMinutes — Q-COMP-1 / A4). Hệ số của mức N = dòng OtIndex N
--     trong bộ hệ số OT của ca ngày đó (giống engine 0157: UQ (bộ, OtIndex)); không có dòng → hệ số NULL.
--   - Công lễ: cột riêng HolidayCardCount, đã nằm trong RecognizedCardCount (Q-HOL-3).
-- Phạm vi (fail-closed): fn_Ta_CanSee(@CurrentUserId, 'ta.timecard.export', pháp nhân của kỳ). Quyền xem KHÔNG đủ (rule 40).
-- Phụ thuộc: 0098, 0100 (fn_Ta_CanSee), 0121/0151 (fn_Ta_Timecard_DayEffective), 0133 (HolidayCardCount), 0137 (kỳ công).
-- Safety: Idempotent (CREATE OR ALTER), không NOLOCK, không dynamic SQL. Không tạo / sửa bảng.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0171: TA timecard period summary (Excel export + payroll feed) ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_PeriodSummary_Get]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @PeriodId UNIQUEIDENTIFIER,
    @MaxRows INT = 20000
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @Le UNIQUEIDENTIFIER, @From DATE, @To DATE, @CanExport BIT = 0;
    SELECT @Le = p.[LegalEntityId], @From = p.[FromDate], @To = p.[ToDate]
    FROM [dbo].[Ta_TimecardPeriods] p
    WHERE p.[Id] = @PeriodId;

    IF @Le IS NOT NULL AND EXISTS (SELECT 1 FROM [dbo].[fn_Ta_CanSee](@CurrentUserId, N'ta.timecard.export', @Le))
        SET @CanExport = 1;

    CREATE TABLE #emp (
        [EmployeeId] UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
        [EmployeeCode] NVARCHAR(50) NULL,
        [EmployeeName] NVARCHAR(300) NULL,
        [OrgUnitName] NVARCHAR(300) NULL,
        [JobTitle] NVARCHAR(300) NULL
    );

    IF @CanExport = 1
        INSERT #emp ([EmployeeId], [EmployeeCode], [EmployeeName], [OrgUnitName], [JobTitle])
        SELECT e.[Id], e.[EmployeeCode],
               LTRIM(RTRIM(CONCAT(pp.[LastName], N' ', pp.[FirstName]))),
               COALESCE(ou.[Name], wa.[DepartmentName], e.[Department]),
               COALESCE(wa.[PositionTitle], e.[JobTitle])
        FROM [dbo].[Hrm_Employees] e
        LEFT JOIN [dbo].[Party_Persons] pp ON pp.[PartyId] = e.[PartyId]
        OUTER APPLY (SELECT TOP (1) w.[OrgUnitId], w.[DepartmentName], w.[PositionTitle]
                     FROM [dbo].[Hrm_WorkAssignments] w
                     WHERE w.[EmployeeId] = e.[Id] AND w.[EffectiveFrom] <= @To AND (w.[EffectiveTo] IS NULL OR w.[EffectiveTo] >= @From)
                     ORDER BY w.[IsPrimary] DESC, w.[EffectiveFrom] DESC) wa
        LEFT JOIN [dbo].[Org_Units] ou ON ou.[Id] = wa.[OrgUnitId]
        WHERE e.[IsDeleted] = 0
          AND (EXISTS (SELECT 1 FROM [dbo].[Ta_TimecardDays] d
                       WHERE d.[EmployeeId] = e.[Id] AND d.[PeriodId] = @PeriodId AND d.[IsDeleted] = 0)
               OR (e.[LegalEntityId] = @Le
                   AND (EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x
                                WHERE x.[EmployeeId] = e.[Id] AND x.[StartDate] <= @To AND (x.[EndDate] IS NULL OR x.[EndDate] >= @From))
                        OR (NOT EXISTS (SELECT 1 FROM [dbo].[Hrm_Employments] x WHERE x.[EmployeeId] = e.[Id]) AND e.[Status] <> N'Resigned'))));

    DECLARE @EmployeeCount INT = (SELECT COUNT(1) FROM #emp);
    IF @EmployeeCount > @MaxRows DELETE FROM #emp;   -- vượt giới hạn: chỉ trả số đếm, không trả dòng nào

    -- (1) Kỳ
    SELECT p.[Id] AS [PeriodId], p.[Code] AS [PeriodCode], p.[LegalEntityId], le.[Name] AS [LegalEntityName],
           p.[FromDate], p.[ToDate], p.[Status], p.[LockedAtUtc],
           @CanExport AS [CanExport], @EmployeeCount AS [EmployeeCount]
    FROM [dbo].[Ta_TimecardPeriods] p
    JOIN [dbo].[Org_LegalEntities] le ON le.[Id] = p.[LegalEntityId]
    WHERE p.[Id] = @PeriodId;

    -- Ngày công của kỳ, đã áp giá trị hiệu lực; IsPayableDay = ngày bắt buộc không phải lễ.
    SELECT d.[EmployeeId], d.[ShiftId],
           CONVERT(BIT, CASE WHEN d.[DayType] <> N'Holiday' AND d.[RequiredMinutes] > 0 THEN 1 ELSE 0 END) AS [IsPayableDay],
           ev.[WorkingCardCount], ev.[NonOtMinutes], ev.[LeavePaidCardCount], ev.[LeaveUnpaidCardCount], ev.[LeaveSocialInsuranceCardCount],
           ev.[MissionCardCount], ev.[AbsentCardCount], ev.[HolidayCardCount], ev.[RecognizedCardCount],
           ev.[TotalOtMinutes], ev.[OtCompOffMinutes], ev.[CalculatedLateMinutes], ev.[CalculatedEarlyMinutes],
           ev.[NightMinutes], ev.[NightNonOtMinutes],
           ev.[Ot1Minutes], ev.[Ot2Minutes], ev.[Ot3Minutes], ev.[Ot4Minutes], ev.[Ot5Minutes],
           ev.[Ot6Minutes], ev.[Ot7Minutes], ev.[Ot8Minutes], ev.[Ot9Minutes], ev.[Ot10Minutes]
    INTO #day
    FROM #emp e
    JOIN [dbo].[Ta_TimecardDays] d ON d.[EmployeeId] = e.[EmployeeId] AND d.[PeriodId] = @PeriodId AND d.[IsDeleted] = 0
    CROSS APPLY [dbo].[fn_Ta_Timecard_DayEffective](d.[Id]) ev;

    -- (2) Một dòng một nhân viên
    SELECT e.[EmployeeId], e.[EmployeeCode], e.[EmployeeName], e.[OrgUnitName], e.[JobTitle],
           COUNT(x.[EmployeeId]) AS [DayCount],
           ISNULL(SUM(x.[WorkingCardCount]), 0) AS [WorkingCardCount],
           ISNULL(SUM(CASE WHEN x.[IsPayableDay] = 1 THEN x.[NonOtMinutes] ELSE 0 END), 0) AS [NormalWorkingMinutes],
           ISNULL(SUM(x.[LeavePaidCardCount]), 0) AS [LeavePaidCardCount],
           ISNULL(SUM(x.[LeaveUnpaidCardCount]), 0) AS [LeaveUnpaidCardCount],
           ISNULL(SUM(x.[LeaveSocialInsuranceCardCount]), 0) AS [LeaveSocialInsuranceCardCount],
           ISNULL(SUM(x.[MissionCardCount]), 0) AS [MissionCardCount],
           ISNULL(SUM(x.[AbsentCardCount]), 0) AS [AbsentCardCount],
           ISNULL(SUM(x.[HolidayCardCount]), 0) AS [HolidayCardCount],
           ISNULL(SUM(x.[RecognizedCardCount]), 0) AS [RecognizedCardCount],
           ISNULL(SUM(x.[TotalOtMinutes]), 0) AS [PayableOtMinutes],
           ISNULL(SUM(x.[OtCompOffMinutes]), 0) AS [OtCompOffMinutes],
           ISNULL(SUM(x.[CalculatedLateMinutes]), 0) AS [LateMinutes],
           ISNULL(SUM(x.[CalculatedEarlyMinutes]), 0) AS [EarlyMinutes],
           ISNULL(SUM(CASE WHEN x.[IsPayableDay] = 1 THEN x.[NightMinutes]
                           WHEN x.[NightMinutes] > x.[NightNonOtMinutes] THEN x.[NightMinutes] - x.[NightNonOtMinutes]
                           ELSE 0 END), 0) AS [NightMinutes]
    FROM #emp e
    LEFT JOIN #day x ON x.[EmployeeId] = e.[EmployeeId]
    GROUP BY e.[EmployeeId], e.[EmployeeCode], e.[EmployeeName], e.[OrgUnitName], e.[JobTitle]
    ORDER BY e.[OrgUnitName], e.[EmployeeCode], e.[EmployeeId];

    -- (3) Phút OT trả lương theo (nhân viên, mức, hệ số)
    SELECT x.[EmployeeId], v.[OtIndex], l.[RatePercent], SUM(v.[Minutes]) AS [Minutes]
    FROM #day x
    CROSS APPLY (VALUES (1, x.[Ot1Minutes]), (2, x.[Ot2Minutes]), (3, x.[Ot3Minutes]), (4, x.[Ot4Minutes]), (5, x.[Ot5Minutes]),
                        (6, x.[Ot6Minutes]), (7, x.[Ot7Minutes]), (8, x.[Ot8Minutes]), (9, x.[Ot9Minutes]), (10, x.[Ot10Minutes])) v ([OtIndex], [Minutes])
    LEFT JOIN [dbo].[Ta_Shifts] s ON s.[Id] = x.[ShiftId]
    LEFT JOIN [dbo].[Ta_OtScaleLines] l ON l.[OtScaleSetId] = s.[OtScaleSetId] AND l.[OtIndex] = v.[OtIndex]
    WHERE v.[Minutes] <> 0
    GROUP BY x.[EmployeeId], v.[OtIndex], l.[RatePercent]
    ORDER BY x.[EmployeeId], v.[OtIndex], l.[RatePercent];
END;
GO

PRINT '--- Migration 20261205_0171 completed ---';
GO
