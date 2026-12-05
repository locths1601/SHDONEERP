-- =========================================================================
-- MIGRATION: 20261205_0168_TaEngineLateEarlyRequestAllowance.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-4, ticket T27 "đơn vào trễ / ra sớm + dời ngưỡng trong engine")
-- Thiết kế: docs/hrm/TA_CORE_SPEC_V1.md §2.1 (D4), §4.1 (ShiftAllowTimeRule), §10 (G3); thiết kế engine P2 (#Allow)
--
-- Phát hành lại (CREATE OR ALTER) ĐÚNG MỘT thủ tục phase; thủ tục điều phối sp_Ta_Timecard_Calculate, các bảng tạm của 0108
-- và mọi phase khác giữ nguyên:
--   03 Allowance  (thân trước ở 0119)  ngưỡng miễn trễ / sớm của ngày = ngưỡng của quy tắc trễ-sớm của ngày (như 0119)
--                 + LateInMinutes / EarlyOutMinutes của các đơn Ta_LateEarlyRequests ĐÃ DUYỆT của nhân viên có
--                 FromDate <= ngày <= ToDate (D4). LateEarly (0119) đọc #Allow như cũ nên không phải phát hành lại:
--                 trễ / sớm THỰC TẾ không đổi, chỉ trễ / sớm SAU MIỄN và phút châm chước (trả về tử số công) đổi.
--
-- Quy tắc (TBD – default applied):
--   - Chỉ đơn Status = 'Approved'; nháp / đang chờ / từ chối / hủy không có hiệu lực (golden G3, biến thể Submitted).
--   - Nhiều đơn đã duyệt phủ cùng ngày: cộng dồn (thiết kế engine P2 dùng Σ). Service chặn đơn chồng ngày nên bình thường ≤ 1.
--   - Ngày không có quy tắc trễ-sớm mà có đơn: ngưỡng = phút của đơn, trừ MỘT lần theo ngày (BasedOnShiftEndPoints mặc định 1,
--     như A31). Quy tắc theo period (BasedOnShiftEndPoints = 0): phút của đơn cộng vào ngưỡng của TỪNG period (công thức F8).
--   - Ngày lễ: không có đoạn vắng nên không có trễ / sớm (A17); đơn không đổi điều đó.
--
-- Phụ thuộc: 0098 (Ta_LateEarlyRules, Ta_LateEarlyRequests), 0108 (thủ tục điều phối + bảng tạm), 0119 (LateEarly).
-- Safety: Idempotent (CREATE OR ALTER). Không tạo / sửa bảng. Thủ tục chỉ đọc: không transaction, không NOLOCK,
--         không SQL động, không CTE.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0168: TA engine — late/early request allowance ---';
GO

-- =========================================================================
-- 03 Allowance — ngưỡng miễn trễ / sớm của ngày (#Allow) = quy tắc + đơn vào trễ / ra sớm đã duyệt
-- =========================================================================
CREATE OR ALTER PROCEDURE [dbo].[sp_Ta_Timecard_Calc_Allowance]
    @LegalEntityId UNIQUEIDENTIFIER,
    @FromDate DATE,
    @ToDate DATE
AS
BEGIN
    SET NOCOUNT ON;
    IF OBJECT_ID(N'tempdb..#Day') IS NULL OR OBJECT_ID(N'tempdb..#Allow') IS NULL RETURN;

    -- Quy tắc trễ-sớm của ngày = của đổi ca theo ngày nếu có, không thì của ca (#Day.LateEarlyRuleId).
    -- Ngày không có quy tắc và không có đơn → không có dòng #Allow = không miễn phút nào, trừ một lần theo ngày (A31).
    INSERT #Allow ([EmployeeId], [WorkDate], [AllowLate], [AllowEarly], [BasedOnShiftEndPoints], [ApplyOnHoliday])
    SELECT d.[EmployeeId], d.[WorkDate],
           ISNULL(r.[AllowLateInMinutes], 0) + ISNULL(q.[LateIn], 0),
           ISNULL(r.[AllowEarlyOutMinutes], 0) + ISNULL(q.[EarlyOut], 0),
           ISNULL(r.[BasedOnShiftEndPoints], 1),
           ISNULL(r.[ApplyOnHoliday], 0)
    FROM #Day d
    LEFT JOIN [dbo].[Ta_LateEarlyRules] r ON r.[Id] = d.[LateEarlyRuleId]
    -- D4: đơn vào trễ / ra sớm ĐÃ DUYỆT của nhân viên phủ ngày này (cả hai đầu khoảng ngày).
    OUTER APPLY (SELECT SUM(q.[LateInMinutes]) AS [LateIn], SUM(q.[EarlyOutMinutes]) AS [EarlyOut]
                 FROM [dbo].[Ta_LateEarlyRequests] q
                 WHERE q.[EmployeeId] = d.[EmployeeId]
                   AND q.[Status] = N'Approved'
                   AND q.[FromDate] <= d.[WorkDate]
                   AND q.[ToDate] >= d.[WorkDate]) q
    WHERE d.[HasPeriods] = 1
      AND (r.[Id] IS NOT NULL OR q.[LateIn] IS NOT NULL);
END;
GO

PRINT '--- Migration 20261205_0168 completed ---';
GO
