-- =========================================================================
-- MIGRATION: 20261205_0117_TaLogManualSource.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-2, ticket T05 — HR thêm log chấm công bằng tay)
-- Mô tả:
--   1. Q-LOGSRC (TBD – default applied): thêm nguồn log 'Manual' (màn hình hiện "HR nhập tay") vào
--      CK_Ta_AttendanceLogs_Source. Migration 0098 chỉ cho Device / Mobile / Web / Import / Explanation nên log do
--      HR nhập tay không có giá trị nguồn hợp lệ (notes 02 §E — S5). Bỏ CHECK cũ rồi tạo lại với danh sách mới;
--      runner bọc cả file trong một transaction nên không có lúc nào bảng thiếu CHECK.
--   2. Q-PERM-2 (TBD – default applied): ô chọn nhân viên của màn log gọi lookup nhân sự, cần quyền
--      hrm.employee.view. Cấp quyền đó cho mọi nhóm đang có ta.log.view hoặc ta.log.create (không tạo endpoint lookup
--      riêng cho TA). Quyền đi theo đúng nhóm nên phạm vi pháp nhân của thành viên không đổi. Nhóm tạo SAU migration
--      này: quản trị cấp hrm.employee.view cùng lúc với quyền log.
-- Phụ thuộc: 20261204_0098 (Ta_AttendanceLogs), 20261204_0099 (quyền ta.log.*), 20261108_0028 (hrm.employee.view).
-- Safety: Idempotent (chỉ đổi CHECK khi chưa có 'Manual'; chỉ cấp quyền còn thiếu), không NOLOCK, không dynamic SQL,
--         không đổi cột, không xóa dữ liệu. Dữ liệu cũ đều thỏa CHECK mới (danh sách chỉ rộng thêm).
-- =========================================================================

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0117: TA log source Manual + employee lookup permission for log roles ---';
GO

-- =========================================================================
-- PHẦN 1: NGUỒN LOG 'Manual'
-- =========================================================================
IF OBJECT_ID(N'[dbo].[Ta_AttendanceLogs]', N'U') IS NOT NULL
   AND NOT EXISTS (
       SELECT 1 FROM sys.check_constraints cc
       WHERE cc.[parent_object_id] = OBJECT_ID(N'[dbo].[Ta_AttendanceLogs]')
         AND cc.[name] = N'CK_Ta_AttendanceLogs_Source'
         AND cc.[definition] LIKE N'%Manual%')
BEGIN
    IF EXISTS (
        SELECT 1 FROM sys.check_constraints cc
        WHERE cc.[parent_object_id] = OBJECT_ID(N'[dbo].[Ta_AttendanceLogs]') AND cc.[name] = N'CK_Ta_AttendanceLogs_Source')
        ALTER TABLE [dbo].[Ta_AttendanceLogs] DROP CONSTRAINT [CK_Ta_AttendanceLogs_Source];

    ALTER TABLE [dbo].[Ta_AttendanceLogs] WITH CHECK
        ADD CONSTRAINT [CK_Ta_AttendanceLogs_Source]
        CHECK ([Source] IN (N'Device', N'Mobile', N'Web', N'Import', N'Explanation', N'Manual'));
END;
GO

-- =========================================================================
-- PHẦN 2: NHÓM CÓ QUYỀN LOG CHẤM CÔNG ĐƯỢC TRA CỨU NHÂN VIÊN (Q-PERM-2)
-- =========================================================================
INSERT INTO [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId], [GrantedAtUtc])
SELECT DISTINCT ugp.[UserGroupId], targetPerm.[Id], SYSUTCDATETIME()
FROM [dbo].[Identity_UserGroupPermissions] ugp
JOIN [dbo].[Identity_Permissions] logPerm ON logPerm.[Id] = ugp.[PermissionId]
JOIN [dbo].[Identity_Permissions] targetPerm ON targetPerm.[Code] = N'hrm.employee.view'
WHERE logPerm.[Code] IN (N'ta.log.view', N'ta.log.create')
  AND NOT EXISTS (
      SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] existing
      WHERE existing.[UserGroupId] = ugp.[UserGroupId] AND existing.[PermissionId] = targetPerm.[Id]
  );
GO

PRINT '--- Migration 20261205_0117 completed ---';
GO
