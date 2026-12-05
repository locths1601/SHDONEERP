-- =========================================================================
-- MIGRATION: 20261205_0136_TaCalcServiceUser.sql
-- Module: TA — Chấm công & Nghỉ phép (gói TA-3, ticket T17; quyết định A19 trong docs/wiki/ta-business-decisions.md)
-- Mô tả: tài khoản dịch vụ cho lần tính công KHÔNG do người bấm (chạy đêm — T33, log thay đổi — T18, đơn được duyệt — T20).
--   Engine (sp_Ta_Timecard_Calculate) vẫn fail-closed với người dùng NULL; lần chạy hệ thống chạy dưới tài khoản thật này.
--   * Identity_Users 'svc-ta-calc': đang hoạt động (fn_Ta_CanSee đòi IsActive = 1), PasswordHash RỖNG → đăng nhập bằng mật khẩu
--     bị từ chối (AuthService: PASSWORD_LOGIN_NOT_AVAILABLE); không có hồ sơ nhân sự và email ở miền dành riêng '.invalid' nên
--     không SSO nào khớp hay tự liên kết được. Ứng dụng tìm tài khoản theo tên đăng nhập (TaTimecardServiceUser), không theo Id.
--   * Identity_UserGroups 'TA_SYSTEM_CALC' (Global, IsSystem): đúng hai quyền ta.timecard.view + ta.timecard.manage.
--   * Tài khoản là thành viên duy nhất của nhóm.
-- Tắt tính công tự động khẩn cấp: UPDATE [dbo].[Identity_Users] SET [IsActive] = 0 WHERE [Username] = N'svc-ta-calc';
--   (lần chạy hệ thống sau đó thất bại với TA_SERVICE_USER_MISSING; lần chạy HR bấm không bị ảnh hưởng).
-- Idempotent: tạo khi chưa có; chạy lại không đổi Id, không bật lại tài khoản đã bị khóa, luôn xoá mật khẩu nếu ai đó đã đặt.
-- Phụ thuộc: 0002 (Identity_*), 0099 (quyền ta.timecard.*).
-- =========================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
PRINT '--- Migration 20261205_0136: TA calculation service user (A19) ---';
GO

BEGIN TRAN;

DECLARE @Username NVARCHAR(50) = N'svc-ta-calc';
DECLARE @GroupCode NVARCHAR(50) = N'TA_SYSTEM_CALC';

IF NOT EXISTS (SELECT 1 FROM [dbo].[Identity_Users] WHERE [Username] = @Username)
BEGIN
    INSERT [dbo].[Identity_Users] ([Id], [Username], [Email], [PasswordHash], [FullName], [IsActive], [MustChangePassword])
    VALUES ('B0000000-0000-0000-0000-000000000171', @Username, N'svc-ta-calc@system.invalid', N'',
            N'[HỆ THỐNG] Tính công tự động (TA)', 1, 0);
END
ELSE
BEGIN
    -- Không bao giờ đăng nhập được bằng mật khẩu, kể cả khi ai đó đã đặt mật khẩu cho tài khoản này.
    UPDATE [dbo].[Identity_Users]
    SET [PasswordHash] = N'', [UpdatedAtUtc] = SYSUTCDATETIME()
    WHERE [Username] = @Username AND [PasswordHash] <> N'';
END;

DECLARE @UserId UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Identity_Users] WHERE [Username] = @Username);

IF NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroups] WHERE [Code] = @GroupCode)
BEGIN
    INSERT [dbo].[Identity_UserGroups] ([Code], [Name], [Description], [ScopeType], [IsSystem], [IsActive])
    VALUES (@GroupCode, N'Hệ thống — tính công tự động', N'Chỉ dành cho tài khoản dịch vụ svc-ta-calc (A19). Không thêm người dùng khác.',
            N'Global', 1, 1);
END;

DECLARE @GroupId UNIQUEIDENTIFIER = (SELECT [Id] FROM [dbo].[Identity_UserGroups] WHERE [Code] = @GroupCode);

INSERT [dbo].[Identity_UserGroupPermissions] ([UserGroupId], [PermissionId])
SELECT @GroupId, p.[Id]
FROM [dbo].[Identity_Permissions] p
WHERE p.[Code] IN (N'ta.timecard.view', N'ta.timecard.manage')
  AND NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupPermissions] gp WHERE gp.[UserGroupId] = @GroupId AND gp.[PermissionId] = p.[Id]);

IF (SELECT COUNT(1) FROM [dbo].[Identity_UserGroupPermissions] gp
    JOIN [dbo].[Identity_Permissions] p ON p.[Id] = gp.[PermissionId]
    WHERE gp.[UserGroupId] = @GroupId AND p.[Code] IN (N'ta.timecard.view', N'ta.timecard.manage')) <> 2
    THROW 51171, N'Thiếu quyền ta.timecard.view / ta.timecard.manage (migration 0099 chưa chạy?).', 1;

IF NOT EXISTS (SELECT 1 FROM [dbo].[Identity_UserGroupMembers] WHERE [UserId] = @UserId AND [UserGroupId] = @GroupId)
BEGIN
    INSERT [dbo].[Identity_UserGroupMembers] ([UserId], [UserGroupId]) VALUES (@UserId, @GroupId);
END;

COMMIT;
GO
