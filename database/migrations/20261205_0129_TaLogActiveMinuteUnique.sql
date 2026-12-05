-- =========================================================================
-- MIGRATION: 20261205_0129_TaLogActiveMinuteUnique.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-2, ticket T06 — nhập log chấm công từ tệp)
-- Mô tả: Mỗi nhân viên, mỗi phút chỉ được có MỘT log còn hiệu lực (Status = 'Active').
--   Quy tắc này có từ T05 ("log trùng cùng nhân viên, cùng phút, còn hiệu lực bị từ chối") nhưng chỉ được kiểm ở tầng
--   ứng dụng: hai lần ghi đồng thời (hai người nhập tay, hoặc nhập tệp trong lúc máy đẩy log) đều qua được bước kiểm
--   và sinh hai log trùng. Nhập tệp ghi hàng nghìn log mỗi lần nên khe hở đó không còn là chuyện hiếm.
--   => UNIQUE INDEX có lọc [UX_Ta_AttendanceLogs_ActiveEmployeeMinute] ([EmployeeId], [LogTime]) WHERE [Status] = N'Active'.
--   Log đã hủy (Voided) không tính: hủy một log rồi thêm lại đúng phút đó vẫn được, như T05 đã quy định.
--   Mọi nguồn ghi log (nhập tay, tệp, web, máy, giải trình) phải coi lỗi trùng khóa 2601 trên index này là "log đã có".
-- Dữ liệu đang có: nếu đã lỡ có log trùng (do khe hở nói trên), giữ log được tạo SỚM NHẤT, các log còn lại được HỦY
--   (không xóa — log không bao giờ bị xóa) với lý do ghi rõ migration này; [VoidedByUserId] để NULL vì do hệ thống hủy.
--   Hai log trùng phút cho cùng kết quả tính công nên việc hủy bớt không đổi bảng công.
-- Phụ thuộc: 20261204_0098 (Ta_AttendanceLogs), 20261205_0117 (nguồn Manual).
-- Safety: Idempotent (chỉ hủy khi còn trùng, chỉ tạo index khi chưa có), không NOLOCK, không dynamic SQL, không xóa dữ liệu,
--         không đổi cột. Index có lọc cần QUOTED_IDENTIFIER ON ở phiên ghi — mặc định của SqlClient / EF Core.
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0129: one active attendance log per employee per minute ---';
GO

IF OBJECT_ID(N'[dbo].[Ta_AttendanceLogs]', N'U') IS NOT NULL
   AND NOT EXISTS (
       SELECT 1 FROM sys.indexes i
       WHERE i.[object_id] = OBJECT_ID(N'[dbo].[Ta_AttendanceLogs]') AND i.[name] = N'UX_Ta_AttendanceLogs_ActiveEmployeeMinute')
BEGIN
    -- Log trùng đang có: giữ log tạo sớm nhất của mỗi (nhân viên, phút), hủy phần còn lại.
    ;WITH [Ranked] AS (
        SELECT l.[Id],
               ROW_NUMBER() OVER (PARTITION BY l.[EmployeeId], l.[LogTime] ORDER BY l.[CreatedAtUtc], l.[Id]) AS [Rn]
        FROM [dbo].[Ta_AttendanceLogs] l
        WHERE l.[Status] = N'Active')
    UPDATE l
    SET l.[Status] = N'Voided',
        l.[VoidReason] = N'Trùng log cùng nhân viên, cùng phút — hệ thống hủy khi thêm ràng buộc duy nhất (migration 20261205_0129).',
        l.[VoidedAtUtc] = SYSUTCDATETIME(),
        l.[UpdatedAtUtc] = SYSUTCDATETIME()
    FROM [dbo].[Ta_AttendanceLogs] l
    JOIN [Ranked] r ON r.[Id] = l.[Id]
    WHERE r.[Rn] > 1;

    PRINT CONCAT('    Voided duplicate active logs: ', @@ROWCOUNT);

    CREATE UNIQUE NONCLUSTERED INDEX [UX_Ta_AttendanceLogs_ActiveEmployeeMinute]
        ON [dbo].[Ta_AttendanceLogs] ([EmployeeId], [LogTime])
        WHERE [Status] = N'Active';
END;
GO

PRINT '--- Migration 20261205_0129 completed ---';
GO
