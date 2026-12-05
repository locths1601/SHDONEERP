-- =========================================================================
-- MIGRATION: 20261205_0175_TaRequestScheduleDayFailClosed.sql
-- Module: TA — Chấm công & Nghỉ phép (ticket T38 "TA hardening after review")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §6 (phạm vi đọc), §7 (đơn); rule 15 (@CurrentUserId, fail-closed)
--
-- Phát hành lại (CREATE OR ALTER) ĐÚNG MỘT thủ tục, thân trước ở 0113:
--   sp_Ta_Request_ScheduleDay_GetList — lịch đã resolve của 1 nhân viên để sinh khoảng của đơn nghỉ / công tác.
--   Trước đây không nhận người gọi (an toàn chỉ nhờ service ghi gọi sau khi đã kiểm quyền). Nay nhận @CurrentUserId và
--   fail-closed như mọi sp_Ta_* khác: chỉ trả dữ liệu khi tài khoản đang hoạt động VÀ là chủ hồ sơ nhân viên, hoặc có quyền
--   lập đơn thay (ta.leave_request.create / ta.mission_request.create) tại pháp nhân của nhân viên. Còn lại: không dòng nào.
--   Kết quả (cột, thứ tự) không đổi. Loại đơn mới dùng thủ tục này: thêm mã quyền lập đơn của nó ở một migration mới.
--
-- Phụ thuộc: 0080 (fn_Hrm_AllowedLegalEntities), 0101 (fn_Ta_ResolveSchedule), 0113 (thân trước).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Không NOLOCK, không SQL động.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0175: TA request schedule-day read fails closed ---';
GO

CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Request_ScheduleDay_GetList]
    @CurrentUserId UNIQUEIDENTIFIER = NULL,
    @EmployeeId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;

    -- Người gọi được xem lịch của nhân viên: chủ hồ sơ, hoặc người lập đơn thay tại pháp nhân của nhân viên.
    DECLARE @Allowed BIT = 0;
    IF @CurrentUserId IS NOT NULL
       AND EXISTS (SELECT 1 FROM [dbo].[Identity_Users] u WHERE u.[Id] = @CurrentUserId AND u.[IsActive] = 1)
       AND EXISTS (SELECT 1
                   FROM [dbo].[Hrm_Employees] e
                   WHERE e.[Id] = @EmployeeId AND e.[IsDeleted] = 0
                     AND (e.[UserId] = @CurrentUserId
                          OR e.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.leave_request.create') s)
                          OR e.[LegalEntityId] IN (SELECT s.[LegalEntityId] FROM [dbo].[fn_Hrm_AllowedLegalEntities](@CurrentUserId, N'ta.mission_request.create') s)))
        SET @Allowed = 1;

    -- PeriodsJson: các khoảng của ca KHÔNG phải OT (làm việc + nghỉ giữa ca), theo thứ tự giờ; NULL khi ngày không có ca.
    SELECT r.[WorkDate], r.[DayType], r.[HasEmployment],
           (SELECT p.[StartOffsetMinutes] AS [startOffsetMinutes], p.[EndOffsetMinutes] AS [endOffsetMinutes], p.[IsWorking] AS [isWorking]
            FROM [dbo].[Ta_ShiftPeriods] p
            WHERE p.[ShiftId] = r.[ShiftId] AND p.[OtIndex] = 0
            ORDER BY p.[StartOffsetMinutes]
            FOR JSON PATH) AS [PeriodsJson]
    FROM [dbo].[fn_Ta_ResolveSchedule](@EmployeeId, @FromDate, @ToDate) r
    WHERE @Allowed = 1
      AND @EmployeeId IS NOT NULL AND @FromDate IS NOT NULL AND @ToDate IS NOT NULL
      AND @ToDate >= @FromDate AND DATEDIFF(DAY, @FromDate, @ToDate) <= 366
    ORDER BY r.[WorkDate];
END;
GO

PRINT '--- Migration 20261205_0175 completed ---';
GO
